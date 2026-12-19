/**
 * SvelteKit adapter for the Cloudflare build (`NUVIO_TARGET=cloudflare`).
 *
 * `@sveltejs/adapter-cloudflare` runs the app in a stateless Worker. This app
 * is a stateful server (a SQLite database, in-memory pub/sub for live
 * updates, a background sync), so instead the server runs inside one SQLite
 * Durable Object (`cloudflare/worker.ts`), and this adapter only lays out the
 * pieces for Wrangler:
 *
 *   build-cloudflare/assets/   client, prerendered pages and /static, served by Workers Static Assets
 *   build-cloudflare/server/   the SvelteKit server, `server/server.js` exports `server`
 *   build-cloudflare/meta.js   build facts the Worker entry needs
 *
 * `wrangler deploy` (wrangler.jsonc) then bundles `cloudflare/worker.ts`.
 */
import fs from "node:fs";
import path from "node:path";

/** @returns {import('@sveltejs/kit').Adapter} */
export default function adapter({ out = "build-cloudflare" } = {}) {
	return {
		name: "nuvio-cloudflare",
		adapt(builder) {
			fs.rmSync(out, { recursive: true, force: true });

			const assets = path.join(out, "assets");
			const base = builder.config.paths.base;
			const assetsBase = path.join(assets, base);
			fs.mkdirSync(assetsBase, { recursive: true });
			builder.writeClient(assetsBase);
			builder.writePrerendered(assetsBase);

			const appPath = builder.getAppPath();
			fs.writeFileSync(
				path.join(assets, "_headers"),
				[
					`/${appPath}/*`,
					"  X-Robots-Tag: noindex",
					"  Cache-Control: no-cache",
					`/${appPath}/immutable/*`,
					"  ! Cache-Control",
					"  Cache-Control: public, immutable, max-age=31536000",
					"",
				].join("\n"),
			);

			builder.log.minor("Writing server");
			const server = path.join(out, "server");
			builder.writeServer(server);
			builder.generateServerInstance(path.join(server, "server.js"), {
				serverDirectory: server,
			});

			fs.writeFileSync(
				path.join(out, "meta.js"),
				[
					`export const base = ${JSON.stringify(base)};`,
					`export const appPath = ${JSON.stringify(appPath)};`,
					`export const prerendered = new Set(${JSON.stringify(builder.prerendered.paths)});`,
					"",
				].join("\n"),
			);

			builder.log.success(
				`Built for Cloudflare in ${out}/. Deploy with: bunx wrangler deploy`,
			);
		},
		supports: {
			read: () => true,
		},
	};
}
