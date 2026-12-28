import {
	type Bars,
	commonBars,
	fillScale,
	hasBars,
	measureBars,
	NO_BARS,
	type Size,
	worthFilling,
} from "#lib/player/zoom.js";
import { nextEvent } from "./volume-boost.svelte.ts";

const SAMPLE = { width: 320, height: 180 };
const SAMPLE_EVERY_MS = 2000;
const NEEDED_SAMPLES = 4;
const PROBE_POINTS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7];

/** Throws a `SecurityError` on a cross-origin video loaded without CORS. */
function sampleBars(video: HTMLVideoElement): Bars | null {
	const canvas = document.createElement("canvas");
	canvas.width = SAMPLE.width;
	canvas.height = SAMPLE.height;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) {
		return null;
	}
	context.drawImage(video, 0, 0, SAMPLE.width, SAMPLE.height);
	return measureBars(
		context.getImageData(0, 0, SAMPLE.width, SAMPLE.height).data,
		SAMPLE,
	);
}

/**
 * Samples a second, hidden copy loaded with CORS: the playing one can't be read
 * and reloading it would interrupt playback. A host without CORS just fails.
 */
async function probeBars(
	src: string,
	signal: AbortSignal,
	add: (bars: Bars | null) => void,
) {
	const probe = document.createElement("video");
	const release = () => {
		probe.removeAttribute("src");
		probe.load();
	};
	signal.addEventListener("abort", release, { once: true });
	probe.crossOrigin = "anonymous";
	probe.muted = true;
	probe.playsInline = true;
	probe.preload = "auto";
	probe.src = src;
	try {
		let ready = await nextEvent(probe, "loadedmetadata");
		for (const point of PROBE_POINTS) {
			if (!ready || signal.aborted || !Number.isFinite(probe.duration)) {
				return;
			}
			probe.currentTime = probe.duration * point;
			// biome-ignore lint/performance/noAwaitInLoops: one element seeks to one point at a time
			ready = await nextEvent(probe, "seeked");
			if (ready && !signal.aborted) {
				add(sampleBars(probe));
			}
		}
	} catch {
		// Unreadable after all: no automatic zoom, the button still works.
	} finally {
		signal.removeEventListener("abort", release);
		release();
	}
}

/** The black borders baked into the playing video, once enough frames agree. */
function createBarsWatch(deps: {
	src: () => string;
	video: () => HTMLVideoElement | null;
}) {
	let bars = $state.raw<Bars>(NO_BARS);

	$effect(() => {
		void deps.src();
		const video = deps.video();
		bars = NO_BARS;
		if (!video) {
			return;
		}
		const abort = new AbortController();
		let common: Bars | null = null;
		let samples = 0;
		let lastTime = -1;
		const add = (found: Bars | null) => {
			if (!found) {
				return;
			}
			samples += 1;
			common = common ? commonBars(common, found) : found;
			if (!hasBars(common)) {
				bars = NO_BARS;
				clearInterval(timer);
			} else if (samples >= NEEDED_SAMPLES) {
				bars = common;
			}
		};
		// Goes on once bars are found: a film can open up to the full frame later.
		const timer = setInterval(() => {
			if (
				video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
				video.currentTime === lastTime
			) {
				return;
			}
			lastTime = video.currentTime;
			try {
				add(sampleBars(video));
			} catch {
				clearInterval(timer);
				void probeBars(video.currentSrc, abort.signal, add);
			}
		}, SAMPLE_EVERY_MS);
		return () => {
			clearInterval(timer);
			abort.abort();
		};
	});

	return {
		get bars() {
			return bars;
		},
	};
}

/**
 * Fill the screen: on by itself for a video with black borders baked in, until
 * the viewer decides, and that choice then holds for the next sources.
 */
export function createZoom(deps: {
	src: () => string;
	video: () => HTMLVideoElement | null;
	box: () => Size;
}) {
	const watch = createBarsWatch(deps);
	let choice = $state<boolean | null>(null);
	let frame = $state.raw<Size>({ width: 0, height: 0 });
	let pictureInPicture = $state(false);

	$effect(() => {
		const video = deps.video();
		if (!video) {
			return;
		}
		const measure = () => {
			frame = { width: video.videoWidth, height: video.videoHeight };
		};
		const enter = () => {
			pictureInPicture = true;
		};
		const leave = () => {
			pictureInPicture = false;
		};
		measure();
		leave();
		video.addEventListener("loadedmetadata", measure);
		video.addEventListener("resize", measure);
		video.addEventListener("enterpictureinpicture", enter);
		video.addEventListener("leavepictureinpicture", leave);
		return () => {
			video.removeEventListener("loadedmetadata", measure);
			video.removeEventListener("resize", measure);
			video.removeEventListener("enterpictureinpicture", enter);
			video.removeEventListener("leavepictureinpicture", leave);
		};
	});

	const active = $derived(
		choice ??
			(hasBars(watch.bars) && worthFilling(frame, deps.box(), watch.bars)),
	);
	const scale = $derived(
		active && !pictureInPicture ? fillScale(frame, deps.box(), watch.bars) : 1,
	);

	return {
		get active() {
			return active;
		},
		/** For the video's `transform`; 1 is untouched. */
		get scale() {
			return scale;
		},
		toggle() {
			choice = !active;
		},
	};
}
