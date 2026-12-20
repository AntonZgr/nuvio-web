import { MediaQuery } from "svelte/reactivity";
import {
	type HeldOrientation,
	heldOrientation,
} from "#lib/player/orientation.js";

/** `screen.orientation.lock` isn't in the DOM lib yet (Chrome / Android only). */
type LockableOrientation = ScreenOrientation & {
	lock?: (orientation: HeldOrientation) => Promise<void>;
};

function orientation(): LockableOrientation | null {
	return typeof screen === "undefined" ? null : screen.orientation;
}

/**
 * The lock fullscreen takes: landscape, then, once the phone has been turned
 * sideways, whichever way it's held.
 */
function createOrientationLock() {
	let locked: HeldOrientation = "landscape";
	let turnedSideways = false;

	function lock(held: HeldOrientation) {
		locked = held;
		// Refused on desktop-class browsers and iOS : fullscreen still stands.
		orientation()
			?.lock?.(held)
			.catch(() => undefined);
	}

	function follow(event: DeviceMotionEvent) {
		const held = heldOrientation(event.accelerationIncludingGravity);
		if (held === "landscape") {
			turnedSideways = true;
		}
		// Fullscreen turns the picture sideways while the phone is still upright:
		// wait for the phone to follow before reading upright as "turn back".
		if (held && held !== locked && turnedSideways) {
			lock(held);
		}
	}

	return {
		start() {
			turnedSideways = false;
			lock("landscape");
			addEventListener("devicemotion", follow);
		},
		/** Stop following how the phone is held; the lock itself stays. */
		stop() {
			removeEventListener("devicemotion", follow);
		},
		release() {
			removeEventListener("devicemotion", follow);
			unlockOrientation();
		},
	};
}

function unlockOrientation() {
	try {
		orientation()?.unlock?.();
	} catch {
		// Nothing was locked.
	}
}

/**
 * Drop the fullscreen + landscape lock the player took, on a touch device.
 * The player calls it on unmount unless it's being replaced by the next
 * episode; the player page calls it when it is left.
 */
export function leaveImmersive() {
	if (typeof matchMedia === "undefined") {
		return;
	}
	if (!matchMedia("(pointer: coarse)").matches) {
		return;
	}
	unlockOrientation();
	if (document.fullscreenElement) {
		void document.exitFullscreen().catch(() => undefined);
	}
}

/**
 * The player's touch-device behaviour: a phone wants the video to own the
 * screen, sideways, the moment playback starts : not a pause-triggered info
 * sheet, not a tap anywhere pausing it.
 *
 * - `touch` : a coarse pointer, i.e. a phone / tablet.
 * - `enterImmersive` : fullscreen + landscape lock on the first `playing` of
 *   each source. The browser needs a user gesture for fullscreen; the tap that
 *   picked the stream usually still counts, and when it no longer does, the
 *   next tap on the player retries.
 * - `onFullscreenChange` : lock landscape on entering fullscreen (however it
 *   was entered), release it on leaving. In between, once the phone has been
 *   turned sideways, the lock follows how it's held: turning it back upright
 *   turns the picture back, even with the system's auto-rotate off.
 * - `keepImmersive` : read on unmount. True when another player is about to
 *   take over (next episode): fullscreen then stands. On Android, Chrome's
 *   picture-in-picture *is* fullscreen video, so exiting fullscreen there
 *   dismisses the PiP window and strands the app with only the audio playing.
 */
export function createMobilePlayback(deps: {
	fullscreenTarget: () => Element | null;
	minimized: () => boolean;
	keepImmersive?: () => boolean;
}) {
	const coarse = new MediaQuery("(pointer: coarse)", false);
	let attempted = false;
	let retryOnTap = false;
	const orientationLock = createOrientationLock();
	async function requestFullscreen() {
		const target = deps.fullscreenTarget();
		if (!target || document.fullscreenElement) {
			return true;
		}
		try {
			await target.requestFullscreen({ navigationUI: "hide" });
			return true;
		} catch {
			return false;
		}
	}

	async function enterImmersive() {
		if (!coarse.current || attempted || deps.minimized()) {
			return;
		}
		attempted = true;
		retryOnTap = !(await requestFullscreen());
	}

	/** A tap on the player : the user gesture a refused auto-fullscreen needs. */
	function onTap() {
		if (!retryOnTap) {
			return;
		}
		retryOnTap = false;
		void requestFullscreen();
	}

	function onFullscreenChange() {
		if (!(coarse.current && orientation())) {
			return;
		}
		if (document.fullscreenElement) {
			orientationLock.start();
		} else {
			orientationLock.release();
		}
	}

	function reset() {
		attempted = false;
		retryOnTap = false;
	}

	// Taking over from a player that kept fullscreen (next episode): no
	// `fullscreenchange` fires, so pick the orientation lock up here.
	$effect(() => {
		if (coarse.current && orientation() && document.fullscreenElement) {
			orientationLock.start();
		}
	});

	// Leaving the player (Back, navigation) mustn't strand the app fullscreen
	// and sideways : unless the next episode's player is taking over.
	$effect(() => () => {
		orientationLock.stop();
		if (deps.keepImmersive?.()) {
			return;
		}
		leaveImmersive();
	});

	return {
		get touch() {
			return coarse.current;
		},
		enterImmersive,
		onTap,
		onFullscreenChange,
		reset,
	};
}

/**
 * The player page's side of `keepImmersive`: `advance()` before navigating to
 * another episode, hand `keep` to the player. The outgoing player reads it
 * once on unmount. Leaving the page (whatever is showing, a failed navigation
 * included) drops fullscreen, so a stale mark can't strand it.
 */
export function createImmersiveHandoff() {
	let advancing = false;
	$effect(() => () => leaveImmersive());
	return {
		advance() {
			advancing = true;
		},
		keep() {
			const keep = advancing;
			advancing = false;
			return keep;
		},
	};
}
