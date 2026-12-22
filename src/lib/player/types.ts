import type { SubtitleSize } from "#lib/settings/ui-settings.js";
import type { PlayerInfo } from "./info.ts";

export interface SubtitleTrack {
	id?: string;
	lang: string;
	url: string;
	addonName?: string;
	sdh?: boolean;
}

/** A `SubtitleTrack` with the derived fields the picker renders. */
export interface SubtitleOption extends SubtitleTrack {
	key: string;
	name: string;
	embedded?: boolean;
}

export interface SubtitleAppearance {
	subtitleSize?: SubtitleSize;
	subtitleColor?: string;
	subtitleBackground?: boolean;
	subtitleOutline?: boolean;
}

/** What the viewer changed in the player. */
export interface PlaybackSettingsPatch {
	boost?: number;
	audioTrack?: number;
	/** The picked audio track's language as the file spells it, or "". */
	audioLanguage?: string;
	/** The picked caption's language, or null for none. */
	subtitleLanguage?: string | null;
	subtitleOffset?: number;
}

export interface VideoPlayerProps {
	src: string;
	/** Backdrop image : loading treatment, `<video poster>`, info-overlay bed. */
	poster?: string | null;
	/** 2:3 poster shown in the info overlay. */
	posterImage?: string | null;
	logo?: string | null;
	title: string;
	subheading?: string | null;
	startTime?: number;
	subtitles?: SubtitleTrack[];
	/** Fill the parent instead of holding a 16:9 box (full-page player). */
	fill?: boolean;
	certification?: string | null;
	genres?: string[];
	/** Meta for the in-player info overlay (Info button + auto-on-pause). */
	info?: PlayerInfo | null;
	/** Link to the full detail page, from inside the info overlay. */
	detailHref?: string;
	/** Double-tap seek, hold for 2x, swipe for volume / brightness on touch. */
	touchGestures?: boolean;
	subtitleSize?: SubtitleSize;
	subtitleColor?: string;
	subtitleBackground?: boolean;
	subtitleOutline?: boolean;
	preferredLanguage?: string;
	/** Audio languages wanted, best first : picks the track on a multi-audio source. */
	audioLanguages?: string[];
	/** Restored from a reload : wins over `audioLanguages`. */
	initialAudioTrack?: number | null;
	/** Volume boost level restored from a reload; 1 is off. */
	initialBoost?: number;
	/** The viewer changed the boost or the audio track. */
	initialSubtitleOffset?: number;
	onPlaybackSettings?: (patch: PlaybackSettingsPatch) => void;
	/** The stream label hints at an audio codec the browser can't decode. */
	audioRisky?: boolean;
	/** The stream label hints at a video codec the browser can't decode. */
	videoRisky?: boolean;
	/** Admin enabled server-side ffmpeg transcode fallback in /admin Settings. */
	serverTranscodeEnabled?: boolean;
	/** Browser probe already confirmed the stream's video codec won't decode natively. */
	videoCodecBlocked?: boolean;
	/** Addon-supplied headers (`behaviorHints.proxyHeaders.request`) for server fallback. */
	requestHeaders?: Record<string, string>;
	/** Direct stream URL for the external-player handoff on a fatal error. */
	externalUrl?: string | null;
	/** Intro window in seconds (from TheIntroDB) : drives "Skip intro". */
	introStart?: number | null;
	introEnd?: number | null;
	/** Seconds at which the end credits start : drives the outro handoff. */
	outroStart?: number | null;
	/** Shrink to a corner PiP (the page's end-of-show takeover). */
	minimized?: boolean;
	/**
	 * The next episode's stream is still resolving: the player keeps the
	 * previous source on its `<video>`, paused under the spinner, so the
	 * element (and Android's picture-in-picture with it) survives the swap.
	 */
	pending?: boolean;
	/**
	 * Read on unmount: true when the next episode's player takes over, so
	 * fullscreen (and Android's picture-in-picture with it) stands.
	 */
	keepImmersive?: () => boolean;
	/** Clicking the minimized player brings it back full size. */
	onRestore?: () => void;
	/**
	 * One of the page's own drawers (sources, episodes) is covering the player.
	 * Keeps the pause-triggered info overlay from opening on top of it, where it
	 * would swallow the clicks meant for the drawer.
	 */
	drawerOpen?: boolean;
	onProgress?: (position: number, duration: number) => void;
	onEnded?: () => void;
	/**
	 * The source can't play here (container or codec refused), with the
	 * position reached: the page can hand it to something that can.
	 */
	onUnplayable?: (position: number) => void;
	/** Fired once when playback first reaches `outroStart`. */
	onOutro?: () => void;
	onBack?: () => void;
	onSources?: () => void;
	/** Open the watch party panel. */
	onParty?: () => void;
	/** A watch party is running on this player. */
	partyActive?: boolean;
	/** The `<video>` element, once mounted: a watch party drives it. */
	onVideo?: (video: HTMLVideoElement | null) => void;
	onSubtitleAppearance?: (patch: SubtitleAppearance) => void;
	/** Series only: open the episode drawer. */
	onEpisodes?: () => void;
	/** Series only: jump to the next episode. */
	onNext?: () => void;
}
