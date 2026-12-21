import { untrack } from "svelte";

interface ProgressDeps {
	video: () => HTMLVideoElement | null;
	src: () => string;
	duration: () => number;
	/** The bound `currentTime`: still the last real position once the media is torn down. */
	currentTime: () => number;
	/**
	 * Where this source's saves go. Read once per source: the player keeps its
	 * `<video>` across episodes, and the last save of one must never land under
	 * the next one's id.
	 */
	onProgress: () => ((position: number, duration: number) => void) | undefined;
}

/**
 * Persist watch position: a 15s heartbeat while playing, plus a flush on pause,
 * tab-hide, `pagehide`, a source change and unmount (closing the tab
 * mid-episode otherwise loses up to 15s and the unmount save never runs).
 * Create it before the media attachment, so its source-change flush runs while
 * the outgoing source is still on the element.
 */
export function createProgressReporter(deps: ProgressDeps) {
	// Furthest position reported for the current source : guards against a
	// transient `currentTime` reset (e.g. right after a recovery `video.load()`)
	// pushing `position: 0` over real progress. Cleared via `reset()`.
	let furthest = 0;
	let report: ((position: number, duration: number) => void) | undefined;

	function flush() {
		const video = deps.video();
		const duration = deps.duration();
		// On unmount the media teardown (`load()` with no source) runs first.
		const position =
			video && video.readyState > 0 ? video.currentTime : deps.currentTime();
		if (!(duration > 0 && Number.isFinite(position))) {
			return;
		}
		if (position < 5 && furthest > 30) {
			return;
		}
		furthest = Math.max(furthest, position);
		report ??= untrack(deps.onProgress);
		report?.(position, duration);
	}

	// Leaving a source (or unmounting) flushes its last position, to the
	// reporter it was bound to : `reset()` binds the next one after this runs.
	$effect(() => {
		void deps.src();
		return flush;
	});

	$effect(() => {
		const timer = setInterval(() => {
			const video = deps.video();
			if (video && !video.paused) {
				flush();
			}
		}, 15_000);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (typeof document === "undefined") {
			return;
		}
		const onHide = () => {
			if (document.visibilityState === "hidden") {
				flush();
			}
		};
		document.addEventListener("visibilitychange", onHide);
		window.addEventListener("pagehide", flush);
		return () => {
			document.removeEventListener("visibilitychange", onHide);
			window.removeEventListener("pagehide", flush);
		};
	});

	return {
		flush,
		/** New source: its saves go to the reporter given now. */
		reset() {
			furthest = 0;
			report = untrack(deps.onProgress);
		},
	};
}
