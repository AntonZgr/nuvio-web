// `nuvio:server` is the SvelteKit server the build writes to
// build-cloudflare/server/server.js (aliased in wrangler.jsonc).
import type { Server } from "@sveltejs/kit";

export const server: Server;
