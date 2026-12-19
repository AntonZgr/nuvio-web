/**
 * What the `NuvioInstance` Durable Object hands to the app's server code.
 *
 * Kept on `globalThis`: the Worker entry and the SvelteKit server output are
 * bundled separately (Vite, then Wrangler), so each may carry its own copy of
 * this module, but there is exactly one Durable Object per isolate.
 */

export interface BackgroundTask {
	/** One scheduler pass (the Nuvio sync). Never throws. */
	tick: () => Promise<void>;
	/** Whether another pass should be scheduled. */
	hasWork: () => boolean;
}

interface InstanceState {
	storage?: DurableObjectStorage;
	background?: BackgroundTask;
	startedAt: number;
}

const KEY = Symbol.for("nuvio.cloudflare.instance");

function state(): InstanceState {
	const global = globalThis as unknown as Record<
		symbol,
		InstanceState | undefined
	>;
	global[KEY] ??= { startedAt: Date.now() };
	return global[KEY];
}

export function setInstanceStorage(storage: DurableObjectStorage): void {
	state().storage = storage;
}

export function instanceStorage(): DurableObjectStorage {
	const storage = state().storage;
	if (!storage) {
		throw new Error(
			"The database is only available inside the NuvioInstance Durable Object.",
		);
	}
	return storage;
}

export function registerBackgroundTask(task: BackgroundTask): void {
	state().background = task;
}

export function backgroundTask(): BackgroundTask | undefined {
	return state().background;
}

export function instanceStartedAt(): number {
	return state().startedAt;
}
