import type { UserDataEvent } from "#lib/userdata/types.js";
import { resolve } from "$app/paths";
import type { SyncCursors } from "./types.ts";

/**
 * A pushed change is applied as is when it follows on from our cursors,
 * dropped when we already have it, and anything else is a gap a delta pull
 * fills (so is every change before the first snapshot).
 */
export function streamedAction(
	ours: SyncCursors,
	event: UserDataEvent,
	bootstrapped: boolean,
): "skip" | "apply" | "catch-up" {
	const keys = Object.keys(ours) as Array<keyof SyncCursors>;
	if (keys.every((key) => event.cursors[key] <= ours[key])) {
		return "skip";
	}
	if (bootstrapped && keys.every((key) => event.since[key] === ours[key])) {
		return "apply";
	}
	return "catch-up";
}

const POLL_MS = 90_000;
// While the stream is open the poll is only a safety net.
const STREAMING_POLL_MS = 10 * 60_000;
/**
 * How long a hidden tab keeps its stream. A tab left behind a player in
 * VLC, or in the background, then holds no connection at all: on Cloudflare
 * an open stream keeps the Durable Object running (and billed), and on any
 * server it is a socket nobody reads. Coming back pulls what changed.
 */
export const HIDDEN_GRACE_MS = 30_000;

/**
 * A tab's live connection to its profile's server-sent changes
 * (`/api/events`), and the delta poll it paces: every 90 s without it, every
 * 10 min while it is open. One per tab; the server fans out.
 */
export class LiveSync {
	#source: EventSource | undefined;
	#timer: ReturnType<typeof setInterval> | undefined;
	#pollMs = 0;
	#suspendTimer: ReturnType<typeof setTimeout> | undefined;
	#suspended = false;

	constructor(
		private readonly profileId: number,
		private readonly handlers: {
			poll: () => void;
			/** After a reconnect: whatever changed meanwhile never came down. */
			catchUp: () => void;
			change: (event: UserDataEvent) => void;
		},
	) {
		this.#poll(POLL_MS);
	}

	/** Opens the stream unless offline, suspended, or one is already open or connecting. */
	connect(): void {
		if (
			this.#suspended ||
			typeof EventSource === "undefined" ||
			navigator.onLine === false ||
			(this.#source && this.#source.readyState !== EventSource.CLOSED)
		) {
			return;
		}
		const source = new EventSource(
			`${resolve("api/events")}?profile=${this.profileId}`,
		);
		this.#source = source;
		let opened = false;
		source.onopen = () => {
			this.#poll(STREAMING_POLL_MS);
			if (opened) {
				this.handlers.catchUp();
			}
			opened = true;
		};
		// Fires on every failed retry too; `#poll` ignores the repeats.
		source.onerror = () => this.#poll(POLL_MS);
		source.addEventListener("changes", (event) => {
			if (this.#source === source) {
				this.handlers.change(JSON.parse(event.data) as UserDataEvent);
			}
		});
	}

	/**
	 * The tab went hidden: after `HIDDEN_GRACE_MS` the stream closes and the
	 * poll stops, until `resume()`. A quick switch away and back keeps it.
	 */
	suspend(): void {
		if (this.#suspended || this.#suspendTimer !== undefined) {
			return;
		}
		this.#suspendTimer = setTimeout(() => this.#sleep(), HIDDEN_GRACE_MS);
	}

	#sleep(): void {
		this.#suspendTimer = undefined;
		this.#suspended = true;
		clearInterval(this.#timer);
		this.#pollMs = 0;
		this.#source?.close();
		this.#source = undefined;
	}

	/**
	 * The tab is visible again: reopens what `suspend()` closed. Whatever
	 * changed meanwhile is the caller's pull to fetch (the store syncs on
	 * becoming visible anyway).
	 */
	resume(): void {
		clearTimeout(this.#suspendTimer);
		this.#suspendTimer = undefined;
		if (!this.#suspended) {
			this.connect();
			return;
		}
		this.#suspended = false;
		this.#poll(POLL_MS);
		this.connect();
	}

	close(): void {
		clearInterval(this.#timer);
		clearTimeout(this.#suspendTimer);
		this.#suspendTimer = undefined;
		this.#source?.close();
		this.#source = undefined;
	}

	#poll(ms: number): void {
		if (this.#pollMs === ms) {
			return;
		}
		clearInterval(this.#timer);
		this.#pollMs = ms;
		this.#timer = setInterval(this.handlers.poll, ms);
	}
}
