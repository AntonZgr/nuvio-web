// The sockets and resolver `safe-fetch.ts` pins its connections with. The
// Cloudflare build swaps in `net.cloudflare.ts` (see `cloudflare/vite.ts`),
// where a Worker has neither and `platformFetch` takes over.
import { lookup as dnsLookup } from "node:dns/promises";
import nodeHttp from "node:http";
import nodeHttps from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";

export const lookup: typeof dnsLookup | null = dnsLookup;
export const http: typeof nodeHttp | null = nodeHttp;
export const https: typeof nodeHttps | null = nodeHttps;
export { isIP, Readable };

/**
 * When set, `pinnedFetch` hands the request to it instead of opening its own
 * socket. Never set on Bun: only the pinned socket closes DNS rebinding there.
 */
export const platformFetch:
	| ((url: URL, init: RequestInit) => Promise<Response>)
	| null = null;
