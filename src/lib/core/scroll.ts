import { tick } from "svelte";

const MAX_RESTORE_FRAMES = 12;

let cancelActiveRestore: (() => void) | null = null;

/** Read the current window scroll offset, returning 0 outside the browser. */
export function captureScrollY(): number {
	return typeof window !== "undefined" ? window.scrollY : 0;
}

/**
 * Restore the window scroll offset once Svelte flushes DOM updates, overriding
 * global smooth-scroll and retrying briefly across animation frames until the
 * page height catches up (or stopping immediately on user interaction).
 */
export function restoreScrollY(y: number): void {
	cancelActiveRestore?.();
	cancelActiveRestore = null;

	if (typeof window === "undefined" || y <= 0) {
		return;
	}

	let cancelled = false;
	const cleanup = () => {
		window.removeEventListener?.("wheel", stop);
		window.removeEventListener?.("touchstart", stop);
		window.removeEventListener?.("pointerdown", stop);
		if (cancelActiveRestore === stop) {
			cancelActiveRestore = null;
		}
	};
	const stop = () => {
		cancelled = true;
		cleanup();
	};
	cancelActiveRestore = stop;
	window.addEventListener?.("wheel", stop, { passive: true, once: true });
	window.addEventListener?.("touchstart", stop, { passive: true, once: true });
	window.addEventListener?.("pointerdown", stop, {
		passive: true,
		once: true,
	});

	let remainingFrames = MAX_RESTORE_FRAMES;
	const apply = () => {
		if (cancelled) {
			return;
		}
		window.scrollTo({ top: y, behavior: "instant" });
		const doc =
			typeof document !== "undefined" ? document.documentElement : null;
		const maxScroll = doc ? doc.scrollHeight - (window.innerHeight || 0) : y;
		if (maxScroll >= y - 2 || remainingFrames <= 1) {
			cleanup();
			return;
		}
		remainingFrames -= 1;
		requestAnimationFrame(apply);
	};

	void tick().then(() => {
		requestAnimationFrame(apply);
	});
}
