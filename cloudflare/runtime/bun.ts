/**
 * Stands in for the `bun` module in the Cloudflare build. The app only takes
 * `RedisClient` from it, for the optional Redis cache: a Worker cannot open a
 * Redis connection, and the in-memory cache of the single Durable Object
 * already outlives requests, so `NUVIO_REDIS_URL` is refused there. The
 * methods only exist for the type checker: construction always throws.
 */
export class RedisClient {
	constructor(_url?: string, _options?: unknown) {
		throw new Error(
			"NUVIO_REDIS_URL is not supported on Cloudflare: unset it, the cache lives in the Durable Object's memory.",
		);
	}
	connect(): Promise<void> {
		return Promise.resolve();
	}
	get(_key: string): Promise<string | null> {
		return Promise.resolve(null);
	}
	set(..._args: unknown[]): Promise<unknown> {
		return Promise.resolve(null);
	}
	del(..._keys: string[]): Promise<number> {
		return Promise.resolve(0);
	}
	close(): void {
		// never connected
	}
}

export default { RedisClient };
