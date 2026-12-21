import { goto } from "$app/navigation";
import { createImmersiveHandoff } from "./mobile.svelte.ts";

/**
 * Moving the player page to another episode without letting go of its
 * `<video>`. On Android that element is the picture-in-picture window:
 * replacing it, or leaving fullscreen, closes the window and leaves the app
 * backgrounded with only the audio playing.
 *
 * `go(href)` navigates and holds the current stream: until the new page's
 * stream is playable, `src` stays on the held one and `pending` is true. As
 * soon as it is playable (swapped in place on the same element), or turns out
 * not to be (no stream, a debrid download, an unplayable codec), the hold lets
 * go. `keepImmersive` goes to the player, for the fullscreen side.
 */
export function createEpisodeHandoff(deps: {
	/** The video id the page is on. */
	id: () => string;
	/** What the page would play right now, or null. */
	playable: () => string | null;
	/** The page is still working out what to play. */
	loading: () => boolean;
}) {
	const immersive = createImmersiveHandoff();
	let held = $state.raw<{ from: string; src: string } | null>(null);

	$effect(() => {
		if (
			held &&
			deps.id() !== held.from &&
			(deps.playable() || !deps.loading())
		) {
			held = null;
			// Swapped in place: no unmount will read the fullscreen flag.
			if (deps.playable()) {
				immersive.keep();
			}
		}
	});

	const src = $derived(
		deps.playable() ?? (held && deps.loading() ? held.src : null),
	);

	return {
		go(href: Parameters<typeof goto>[0]) {
			const playable = deps.playable();
			held = playable ? { from: deps.id(), src: playable } : null;
			immersive.advance();
			void goto(href);
		},
		/** The source the player shows. */
		get src() {
			return src;
		},
		/** It's the held one, waiting on the next episode's. */
		get pending() {
			return src !== null && src !== deps.playable();
		},
		keepImmersive: immersive.keep,
	};
}
