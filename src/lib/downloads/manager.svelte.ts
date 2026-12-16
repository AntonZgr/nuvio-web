import { browser } from "$app/env";
import { resolve } from "$app/paths";
import { retryDelayMs } from "./failure.ts";
import { DOWNLOADS_DIR, downloadFileUrl } from "./files.ts";
import {
	addLocalDownload,
	pauseLocalDownload,
	removeLocalDownload,
	resumeLocalDownload,
} from "./local-downloads.remote.ts";
import type { LocalListing } from "./local-downloads-data.ts";
import { deleteDownload, listDownloads, putDownload } from "./store.ts";
import type {
	DownloadRecord,
	NewDownload,
	WorkerCommand,
	WorkerEvent,
} from "./types.ts";

/**
 * The page side of downloads: the reactive list for the current profile, and
 * the queue that feeds the worker one download at a time.
 *
 * One at a time on purpose : a single download saturates most connections, and
 * a finished title beats three half-finished ones when the train goes into the
 * tunnel. A download interrupted by closing the tab is `downloading` in
 * IndexedDB with nobody working on it; `attach` puts it back in the queue and
 * the worker resumes it from what is already on disk.
 *
 * A web app can't keep downloading in the background: a locked phone freezes
 * it (iOS within seconds), and the request dies with the connection. So a
 * download that drops its connection goes back in the queue instead of
 * failing, and the queue holds while the app is hidden or offline, picking up
 * from what is on disk the moment it is back in front.
 *
 * In the desktop app the server downloads into a folder on the computer
 * instead (`local-downloads.ts`): the list comes from there, polled while
 * something is queued or running, and every change goes through it.
 */

/** How often the list is re-read while the desktop app's server downloads. */
const POLL_MS = 1000;

/** The profile whose downloads the offline page lists (no session there). */
const LAST_OWNER_KEY = "nuvio:downloads-owner";

export function lastDownloadsOwner(): string | null {
	try {
		return localStorage.getItem(LAST_OWNER_KEY);
	} catch {
		return null;
	}
}

async function removeFiles(id: string): Promise<void> {
	try {
		const root = await navigator.storage.getDirectory();
		const dir = await root.getDirectoryHandle(DOWNLOADS_DIR);
		await dir.removeEntry(id, { recursive: true });
	} catch {
		// Nothing on disk yet, or already gone.
	}
}

/** Where a finished download plays from : the service worker serves it. */
export function playbackUrl(record: DownloadRecord): string | null {
	return record.status === "done" && record.entry
		? downloadFileUrl(record, record.entry)
		: null;
}

class DownloadManager {
	items = $state<DownloadRecord[]>([]);
	ready = $state(false);
	/** In the desktop app: the folder downloads go to, and its free space. */
	folder = $state<{ path: string; free: number | null } | null>(null);
	#onDisk = $state(false);
	#poll: ReturnType<typeof setTimeout> | null = null;

	#owner: string | null = null;
	#worker: Worker | null = null;
	#active: string | null = null;
	/** Subtitle sources wait here until the worker plans the download. */
	readonly #subtitles = new Map<string, NewDownload["subtitleSources"]>();
	/** Resolved when the worker lets go of a download (see `remove`). */
	readonly #released = new Map<string, () => void>();
	/** Dropped connections in a row, per download; progress clears it. */
	readonly #retries = new Map<string, number>();
	/** Set while the queue waits out a retry delay, or for the app to wake. */
	#held: ReturnType<typeof setTimeout> | "until-wake" | null = null;

	constructor() {
		if (browser) {
			// The app came back to the front, or back online: pick the queue up.
			const wake = () => {
				if (document.visibilityState === "visible" && navigator.onLine) {
					this.#release();
					this.#pump();
				}
			};
			document.addEventListener("visibilitychange", wake);
			window.addEventListener("online", wake);
		}
	}

	/** Downloads go to a folder on this computer, through the desktop app's server. */
	get onDisk(): boolean {
		return this.#onDisk;
	}

	get supported(): boolean {
		return (
			this.#onDisk ||
			(browser &&
				"storage" in navigator &&
				typeof navigator.storage.getDirectory === "function" &&
				typeof Worker !== "undefined")
		);
	}

	async attach(owner: string, onDisk = false): Promise<void> {
		if (owner === this.#owner && onDisk === this.#onDisk) {
			return;
		}
		if (onDisk) {
			this.#owner = owner;
			this.#onDisk = true;
			await this.#refresh();
			return;
		}
		if (!this.supported) {
			return;
		}
		this.#owner = owner;
		try {
			localStorage.setItem(LAST_OWNER_KEY, owner);
		} catch {
			// Storage blocked : the offline page just won't list anything.
		}
		const rows = await listDownloads(owner);
		if (owner !== this.#owner) {
			return;
		}
		for (const row of rows) {
			if (row.status === "downloading") {
				row.status = "queued";
			}
		}
		this.items = rows;
		this.ready = true;
		this.#pump();
	}

	/** Sign-out: stop working and forget whose downloads the offline page shows. */
	forget(): void {
		this.#stopPolling();
		this.#onDisk = false;
		this.folder = null;
		this.#worker?.terminate();
		this.#worker = null;
		this.#active = null;
		this.#release();
		this.#retries.clear();
		this.#owner = null;
		this.items = [];
		this.ready = false;
		try {
			localStorage.removeItem(LAST_OWNER_KEY);
		} catch {
			// no-op : storage unavailable
		}
	}

	/** The download of one video (a movie, or one episode), if any. */
	find(videoId: string): DownloadRecord | undefined {
		return this.items.find((item) => item.videoId === videoId);
	}

	async add(input: NewDownload): Promise<void> {
		const owner = this.#owner;
		if (!owner || this.find(input.videoId)) {
			return;
		}
		if (this.#onDisk) {
			this.#show(await addLocalDownload(input));
			return;
		}
		// Ask once for storage the browser won't evict under pressure; a no
		// on its own changes nothing.
		void navigator.storage.persist?.().catch(() => false);
		const { subtitleSources, ...fields } = input;
		const record: DownloadRecord = {
			...fields,
			id: crypto.randomUUID(),
			owner,
			kind: null,
			entry: null,
			mimeType: null,
			status: "queued",
			error: null,
			bytes: 0,
			totalBytes: null,
			filesDone: 0,
			filesTotal: null,
			subtitles: [],
			createdAt: Date.now(),
			completedAt: null,
		};
		this.#subtitles.set(record.id, subtitleSources);
		this.items.unshift(record);
		await putDownload(record);
		this.#pump();
	}

	pause(id: string): void {
		if (this.#onDisk) {
			void pauseLocalDownload(id).then(
				(listing) => this.#show(listing),
				() => this.#refresh(),
			);
			return;
		}
		if (this.#active === id) {
			this.#send({ type: "abort", id });
			return;
		}
		this.#patch(id, { status: "paused" });
	}

	resume(id: string): void {
		if (this.#onDisk) {
			void resumeLocalDownload(id).then(
				(listing) => this.#show(listing),
				() => this.#refresh(),
			);
			return;
		}
		this.#patch(id, { status: "queued", error: null });
		this.#pump();
	}

	async remove(id: string): Promise<void> {
		if (this.#onDisk) {
			await removeLocalDownload(id).then(
				(listing) => this.#show(listing),
				() => this.#refresh(),
			);
			return;
		}
		if (this.#active === id) {
			// The worker holds open handles on the files until it stops.
			const released = new Promise<void>((resolve) => {
				this.#released.set(id, resolve);
			});
			this.#send({ type: "abort", id });
			await released;
		}
		this.items = this.items.filter((item) => item.id !== id);
		this.#subtitles.delete(id);
		await removeFiles(id);
		await deleteDownload(id);
	}

	/** Re-reads the folder's list; a failed read keeps what is shown. */
	async #refresh(): Promise<void> {
		const owner = this.#owner;
		try {
			const response = await fetch(resolve("api/downloads/local"));
			if (response.ok) {
				if (owner === this.#owner && this.#onDisk) {
					this.#show((await response.json()) as LocalListing);
				}
				return;
			}
		} catch {
			// The server is on this computer: try again shortly.
		}
		if (owner === this.#owner && this.#onDisk) {
			this.#stopPolling();
			this.#poll = setTimeout(() => void this.#refresh(), POLL_MS);
		}
	}

	#show(listing: LocalListing): void {
		this.items = listing.items;
		this.folder = { path: listing.folder, free: listing.free };
		this.ready = true;
		this.#schedule();
	}

	/** Polls only while something is waiting or downloading. */
	#schedule(): void {
		this.#stopPolling();
		const busy = this.items.some(
			(item) => item.status === "queued" || item.status === "downloading",
		);
		if (this.#onDisk && busy) {
			this.#poll = setTimeout(() => void this.#refresh(), POLL_MS);
		}
	}

	#stopPolling(): void {
		if (this.#poll) {
			clearTimeout(this.#poll);
			this.#poll = null;
		}
	}

	#release(): void {
		if (this.#held !== null && this.#held !== "until-wake") {
			clearTimeout(this.#held);
		}
		this.#held = null;
	}

	/**
	 * A dropped connection: back in the queue, to be retried once the app is in
	 * front and online, after a growing delay. Retries while hidden don't count,
	 * since that is the OS freezing the app, not the source failing. Returns
	 * false once it has failed too often in a row to keep trying.
	 */
	#requeue(id: string): boolean {
		const asleep =
			document.visibilityState === "hidden" || navigator.onLine === false;
		const attempt = asleep ? 0 : (this.#retries.get(id) ?? 0) + 1;
		const delay = asleep ? null : retryDelayMs("network", attempt);
		if (!asleep && delay === null) {
			this.#retries.delete(id);
			return false;
		}
		this.#retries.set(id, attempt);
		this.#patch(id, { status: "queued", error: null });
		this.#release();
		this.#held =
			delay === null
				? "until-wake"
				: setTimeout(() => {
						this.#held = null;
						this.#pump();
					}, delay);
		return true;
	}

	#patch(id: string, patch: Partial<DownloadRecord>): void {
		const item = this.items.find((row) => row.id === id);
		if (!item) {
			return;
		}
		Object.assign(item, patch);
		void putDownload($state.snapshot(item) as DownloadRecord);
	}

	#send(command: WorkerCommand): void {
		if (!this.#worker) {
			this.#worker = new Worker(
				new URL("./download.worker.ts", import.meta.url),
				{ type: "module" },
			);
			this.#worker.addEventListener(
				"message",
				(event: MessageEvent<WorkerEvent>) => this.#receive(event.data),
			);
		}
		this.#worker.postMessage(command);
	}

	/** Oldest queued first, so the queue runs in the order it was filled. */
	#pump(): void {
		if (this.#active || this.#held !== null) {
			return;
		}
		const next = this.items.findLast((item) => item.status === "queued");
		if (!next) {
			return;
		}
		this.#active = next.id;
		this.#patch(next.id, { status: "downloading" });
		this.#send({
			type: "start",
			record: $state.snapshot(next) as DownloadRecord,
			subtitleSources: this.#subtitles.get(next.id) ?? [],
		});
	}

	#receive(event: WorkerEvent): void {
		switch (event.type) {
			case "progress":
				this.#retries.delete(event.id);
				this.#patch(event.id, event.patch);
				return;
			case "done":
				this.#retries.delete(event.id);
				this.#patch(event.id, event.patch);
				this.#subtitles.delete(event.id);
				break;
			case "failed":
				if (event.error !== "network" || !this.#requeue(event.id)) {
					this.#patch(event.id, { status: "error", error: event.error });
				}
				break;
			case "aborted":
				this.#patch(event.id, { status: "paused" });
				break;
			default:
				return;
		}
		if (this.#active === event.id) {
			this.#active = null;
		}
		this.#released.get(event.id)?.();
		this.#released.delete(event.id);
		this.#pump();
	}
}

export const downloads = new DownloadManager();
