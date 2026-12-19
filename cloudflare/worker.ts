/**
 * Cloudflare entry point (see docs/cloudflare.md).
 *
 *   request ──► Workers Static Assets   (client bundle, /static: served
 *                │                       without running any code)
 *                └─► this Worker ──► Cloudflare Access check
 *                                └─► NuvioInstance Durable Object
 *                                     ├─ the SvelteKit server
 *                                     ├─ SQLite (ctx.storage.sql)
 *                                     └─ alarm → Nuvio sync
 *
 * One Durable Object, addressed by a fixed name, plays the part of the single
 * long-running Bun process: the stores, the in-memory pub/sub behind the
 * live updates and watch parties, and the sync scheduler all live in it, so
 * the app code runs unchanged.
 */
import { DurableObject } from "cloudflare:workers";
// Written by `NUVIO_TARGET=cloudflare bun run build` (cloudflare/adapter.js).
import { server } from "nuvio:server";
import { type AccessEnv, accessDisabled, verifyAccess } from "./access.ts";
import { backgroundTask, setInstanceStorage } from "./runtime/state.ts";

export interface Env extends AccessEnv {
	/**
	 * Comma-separated path prefixes reachable without Access, for paths an
	 * Access "Bypass" policy lets through (e.g. watch-party links for guests:
	 * `/party/,/api/party/`). Empty by default.
	 */
	ACCESS_PUBLIC_PATHS?: string;
	ASSETS: Fetcher;
	INSTANCE: DurableObjectNamespace<NuvioInstance>;
	[variable: string]: unknown;
}

/** How long after a request (or the last pass) the next background pass runs. */
const BACKGROUND_INTERVAL_MS = 5 * 60_000;
const INSTANCE_NAME = "instance";

/** SvelteKit's `env` takes the plain variables and secrets, not the bindings. */
function stringEnv(env: Env): Record<string, string> {
	return Object.fromEntries(
		Object.entries(env).filter(
			(entry): entry is [string, string] => typeof entry[1] === "string",
		),
	);
}

export class NuvioInstance extends DurableObject<Env> {
	readonly #ready: Promise<void>;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		setInstanceStorage(ctx.storage);
		this.#ready = server.init({
			env: stringEnv(env),
			read: (file: string) => {
				const body = env.ASSETS.fetch(
					new Request(`https://assets.invalid/${file}`),
				).then((response) => {
					if (!(response.ok && response.body)) {
						throw new Error(`Could not read asset ${file}: ${response.status}`);
					}
					return response.body;
				});
				// `read` wants a stream now; hand one over that fills once the asset arrives.
				const { readable, writable } = new TransformStream<
					Uint8Array,
					Uint8Array
				>();
				body
					.then((stream) => stream.pipeTo(writable))
					.catch((error) => writable.abort(error));
				return readable;
			},
		});
		// No request is handled before the server (and its hooks' `init`) is ready.
		ctx.blockConcurrencyWhile(() => this.#ready);
	}

	async fetch(request: Request): Promise<Response> {
		await this.#ready;
		const response = await server.respond(request, {
			getClientAddress: () => request.headers.get("cf-connecting-ip") ?? "",
			// App.Platform is typed for Bun (src/app.d.ts); here it carries the bindings.
			platform: { env: this.env, ctx: this.ctx } as unknown as App.Platform,
		});
		this.ctx.waitUntil(this.#scheduleBackground());
		return response;
	}

	async alarm(): Promise<void> {
		await this.#ready;
		const task = backgroundTask();
		if (!task) {
			return;
		}
		await task.tick();
		await this.#scheduleBackground();
	}

	/** Arms the alarm while the sync has anyone to visit or anything to push. */
	async #scheduleBackground(): Promise<void> {
		const task = backgroundTask();
		if (!task?.hasWork()) {
			return;
		}
		if ((await this.ctx.storage.getAlarm()) === null) {
			await this.ctx.storage.setAlarm(Date.now() + BACKGROUND_INTERVAL_MS);
		}
	}
}

export default {
	async fetch(request, env): Promise<Response> {
		const path = new URL(request.url).pathname;
		const isPublic = (env.ACCESS_PUBLIC_PATHS ?? "")
			.split(",")
			.map((prefix) => prefix.trim())
			.some((prefix) => prefix.startsWith("/") && path.startsWith(prefix));
		if (!(isPublic || accessDisabled(env))) {
			const identity = await verifyAccess(request, env).catch(
				(_error: unknown) => null,
			);
			if (!identity) {
				return new Response(
					env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD
						? "Forbidden: open this app through Cloudflare Access."
						: "Forbidden: ACCESS_TEAM_DOMAIN and ACCESS_AUD are not configured (see docs/cloudflare.md).",
					{
						status: 403,
						headers: { "content-type": "text/plain; charset=utf-8" },
					},
				);
			}
		}
		const stub = env.INSTANCE.get(env.INSTANCE.idFromName(INSTANCE_NAME));
		return stub.fetch(request);
	},
} satisfies ExportedHandler<Env>;
