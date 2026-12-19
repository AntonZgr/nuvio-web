/**
 * Hands the platform a periodic background pass (the Nuvio sync). On Bun the
 * process lives on and `NuvioSync` runs its own timer, so there is nothing to
 * hand over. The Cloudflare build (`background.cloudflare.ts`) gives it to the
 * Durable Object, whose alarm runs it while the isolate may otherwise sleep.
 */
export interface BackgroundTask {
	tick: () => Promise<void>;
	hasWork: () => boolean;
}

export function registerBackgroundTask(_task: BackgroundTask): void {
	// Nothing to do on Bun: see above.
}
