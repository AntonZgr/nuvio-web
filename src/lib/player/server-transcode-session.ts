import { m } from "#lib/i18n/index.js";
import { preferredTrackIndex } from "#lib/player/audio-language.js";
import type { AudioTrackOption } from "#lib/player/media.js";
import { bufferedAhead, type TimeRange } from "#lib/player/transmux.js";
import type { AudioPreference } from "#lib/player/transmux-session.js";

const AHEAD_SECONDS = 30;
const PROBE_TIMEOUT_MS = 20_000;

interface ServerAudioTrack extends AudioTrackOption {
	copy: boolean;
}

interface ProbeResponse {
	sessionId: string;
	duration: number;
	mime: string;
	videoCodec: string;
	canCopyVideo: boolean;
	audioTracks: ServerAudioTrack[];
}

export interface ServerTranscodeOptions {
	headers?: Record<string, string>;
	forceVideoTranscode?: boolean;
	forceAudioTranscode?: boolean;
}

interface Attachment {
	el: HTMLVideoElement;
	mediaSource: MediaSource;
	buffer: SourceBuffer;
	mime: string;
	onFatal: (message: string) => void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function ranges(buffered: TimeRanges): TimeRange[] {
	const list: TimeRange[] = [];
	for (let index = 0; index < buffered.length; index++) {
		list.push({ start: buffered.start(index), end: buffered.end(index) });
	}
	return list;
}

function ahead(el: HTMLVideoElement): number {
	return bufferedAhead(ranges(el.buffered), el.currentTime);
}

function idle(buffer: SourceBuffer): Promise<void> {
	return buffer.updating
		? new Promise((resolve) =>
				buffer.addEventListener("updateend", () => resolve(), { once: true }),
			)
		: Promise.resolve();
}

function pickInitialTrack(
	tracks: ServerAudioTrack[],
	preference: AudioPreference,
): number {
	if (tracks.length === 0) {
		return -1;
	}
	if (preference.track !== null && tracks[preference.track]) {
		return preference.track;
	}
	const wanted = preferredTrackIndex(tracks, preference.languages);
	return wanted === -1 ? 0 : wanted;
}

async function requestProbe(
	src: string,
	options: ServerTranscodeOptions,
): Promise<ProbeResponse | null> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
	try {
		const response = await fetch("/api/player/transcode", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				url: src,
				headers: options.headers,
				forceVideoTranscode: options.forceVideoTranscode ?? false,
				forceAudioTranscode: options.forceAudioTranscode ?? false,
			}),
			signal: controller.signal,
		});
		if (!response.ok) {
			return null;
		}
		return (await response.json()) as ProbeResponse;
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

function deleteServerSession(sessionId: string): void {
	void fetch(`/api/player/transcode/${encodeURIComponent(sessionId)}`, {
		method: "DELETE",
		keepalive: true,
	}).catch(() => undefined);
}

async function probeSupported(
	src: string,
	options: ServerTranscodeOptions,
): Promise<ProbeResponse | null> {
	const first = await requestProbe(src, options);
	if (!first) {
		return null;
	}
	if (MediaSource.isTypeSupported(first.mime)) {
		return first;
	}
	deleteServerSession(first.sessionId);
	if (!first.canCopyVideo || options.forceVideoTranscode) {
		return null;
	}
	const retried = await requestProbe(src, {
		...options,
		forceVideoTranscode: true,
	});
	if (retried && MediaSource.isTypeSupported(retried.mime)) {
		return retried;
	}
	if (retried) {
		deleteServerSession(retried.sessionId);
	}
	return null;
}

/**
 * Probes `src` on the server with `ffprobe` and prepares an MSE-backed
 * server-side FFmpeg transcode/remux session for streams the browser cannot
 * decode locally (e.g. AC-3/DTS/TrueHD over plain HTTP, or AVI/Xvid).
 */
export async function prepareServerTranscode(
	src: string,
	preference: AudioPreference,
	options: ServerTranscodeOptions = {},
): Promise<ServerTranscodeSession | null> {
	if (
		typeof MediaSource === "undefined" ||
		!(src.startsWith("http://") || src.startsWith("https://"))
	) {
		return null;
	}
	const probe = await probeSupported(src, options);
	if (!probe) {
		return null;
	}
	const active = pickInitialTrack(probe.audioTracks, preference);
	return new ServerTranscodeSession(probe, active);
}

/**
 * Feeds fragmented MP4 output from the server's FFmpeg endpoint into `<video>`
 * via MediaSource Extensions, supporting seeking, backpressure, and audio-track
 * switching over plain HTTP without WebCodecs.
 */
export class ServerTranscodeSession {
	readonly audioTracks: AudioTrackOption[];
	readonly #probe: ProbeResponse;
	#active: number;
	#disposed = false;
	#generation = 0;
	#streamAbort: AbortController | null = null;
	#pendingTarget: number | null = null;
	#attached: Attachment | null = null;

	constructor(probe: ProbeResponse, active: number) {
		this.#probe = probe;
		this.#active = active;
		this.audioTracks = probe.audioTracks.map((track) => ({
			id: track.id,
			label: track.label,
			language: track.language,
			original: track.original,
		}));
	}

	get activeAudioTrack(): number {
		return this.#active;
	}

	get converting(): boolean {
		const track = this.#probe.audioTracks[this.#active];
		return track ? !track.copy : false;
	}

	get disposed(): boolean {
		return this.#disposed;
	}

	/** Takes over the element at `startAt`. Returns the teardown, which disposes. */
	attach(
		el: HTMLVideoElement,
		startAt: number,
		onFatal: (message: string) => void,
	): () => void {
		const mediaSource = new MediaSource();
		const objectUrl = URL.createObjectURL(mediaSource);
		const onSeeking = () => {
			if (el.currentTime !== this.#pendingTarget && ahead(el) === 0) {
				void this.#restart(el.currentTime);
			}
		};
		mediaSource.addEventListener(
			"sourceopen",
			() => {
				// biome-ignore lint/suspicious/noUnnecessaryConditions: dispose() sets #disposed asynchronously before sourceopen fires
				if (this.#disposed) {
					return;
				}
				const buffer = mediaSource.addSourceBuffer(this.#probe.mime);
				if (this.#probe.duration > 0) {
					mediaSource.duration = this.#probe.duration;
				}
				this.#attached = {
					el,
					mediaSource,
					buffer,
					mime: this.#probe.mime,
					onFatal,
				};
				el.currentTime = startAt;
				el.addEventListener("seeking", onSeeking);
				void this.#restart(startAt);
			},
			{ once: true },
		);
		el.src = objectUrl;
		return () => {
			this.dispose();
			el.removeEventListener("seeking", onSeeking);
			URL.revokeObjectURL(objectUrl);
			el.removeAttribute("src");
			el.load();
		};
	}

	selectAudioTrack(id: number): void {
		if (
			!this.#attached ||
			id === this.#active ||
			!this.#probe.audioTracks[id]
		) {
			return;
		}
		this.#active = id;
		void this.#restart(this.#attached.el.currentTime);
	}

	dispose(): void {
		// biome-ignore lint/suspicious/noUnnecessaryConditions: dispose() sets it (Biome infers the field as its initial `false`)
		if (this.#disposed) {
			return;
		}
		this.#disposed = true;
		this.#generation += 1;
		this.#streamAbort?.abort();
		this.#streamAbort = null;
		this.#attached = null;
		deleteServerSession(this.#probe.sessionId);
	}

	async #evict({ el, buffer }: Attachment): Promise<void> {
		const behind = el.currentTime - 10;
		if (behind > 0) {
			buffer.remove(0, behind);
			await idle(buffer);
		}
		await sleep(500);
	}

	async #tryAppend(
		attached: Attachment,
		data: Uint8Array<ArrayBuffer>,
		mine: number,
	): Promise<boolean> {
		await idle(attached.buffer);
		if (mine !== this.#generation) {
			return true;
		}
		try {
			attached.buffer.appendBuffer(data);
		} catch (error) {
			if ((error as DOMException).name !== "QuotaExceededError") {
				throw error;
			}
			await this.#evict(attached);
			return false;
		}
		await idle(attached.buffer);
		if (ahead(attached.el) > 0) {
			this.#pendingTarget = null;
		}
		return true;
	}

	async #append(data: Uint8Array<ArrayBuffer>, mine: number): Promise<void> {
		while (this.#attached && mine === this.#generation) {
			// biome-ignore lint/performance/noAwaitInLoops: sequential SourceBuffer appends with QuotaExceeded eviction
			if (await this.#tryAppend(this.#attached, data, mine)) {
				return;
			}
		}
	}

	async #reset(
		{ mediaSource, buffer }: Attachment,
		mine: number,
	): Promise<boolean> {
		this.#streamAbort?.abort();
		this.#streamAbort = null;
		await idle(buffer);
		if (mine !== this.#generation) {
			return false;
		}
		if (mediaSource.readyState === "open") {
			buffer.abort();
		}
		if (buffer.buffered.length > 0) {
			buffer.remove(0, Number.POSITIVE_INFINITY);
			await idle(buffer);
		}
		return mine === this.#generation;
	}

	async #waitForBufferHeadroom(
		el: HTMLVideoElement,
		mine: number,
	): Promise<void> {
		while (mine === this.#generation && ahead(el) > AHEAD_SECONDS) {
			// biome-ignore lint/performance/noAwaitInLoops: backpressure while buffer holds enough ahead
			await sleep(250);
		}
	}

	async #pumpStream(
		attached: Attachment,
		url: string,
		mine: number,
		controller: AbortController,
	): Promise<void> {
		const response = await fetch(url, { signal: controller.signal });
		if (!(response.ok && response.body)) {
			throw new Error(`Stream returned ${response.status}`);
		}
		const reader = response.body.getReader();
		for (;;) {
			// biome-ignore lint/performance/noAwaitInLoops: stream chunks sequentially into SourceBuffer
			const { done, value } = await reader.read();
			if (mine !== this.#generation) {
				void reader.cancel().catch(() => undefined);
				return;
			}
			if (done) {
				break;
			}
			if (value.byteLength > 0) {
				await this.#append(value as Uint8Array<ArrayBuffer>, mine);
			}
			await this.#waitForBufferHeadroom(attached.el, mine);
		}
		await idle(attached.buffer);
		if (
			mine === this.#generation &&
			attached.mediaSource.readyState === "open"
		) {
			attached.mediaSource.endOfStream();
		}
	}

	async #restart(time: number): Promise<void> {
		const attached = this.#attached;
		if (!attached) {
			return;
		}
		const mine = ++this.#generation;
		const start = Math.max(0, time);
		this.#pendingTarget = start;
		if (!(await this.#reset(attached, mine))) {
			return;
		}
		attached.buffer.timestampOffset = start;

		const controller = new AbortController();
		this.#streamAbort = controller;
		const audio = Math.max(0, this.#active);
		const url = `/api/player/transcode/${encodeURIComponent(this.#probe.sessionId)}/stream?start=${start.toFixed(3)}&audio=${audio}`;

		try {
			await this.#pumpStream(attached, url, mine, controller);
		} catch (error) {
			const aborted =
				error instanceof DOMException && error.name === "AbortError";
			if (mine === this.#generation && !aborted) {
				attached.onFatal(m.player_error_stream());
			}
		}
	}
}
