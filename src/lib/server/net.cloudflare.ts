// Cloudflare build of `net.ts`. A Worker has no resolver and no raw HTTP
// sockets, and it cannot reach loopback, link-local or private addresses
// anyway (there is no host or metadata service behind it), so `pinnedFetch`
// becomes a plain `fetch` that never follows redirects (`safeFetch` re-checks
// each hop) and never sends cookies.
import type { lookup as dnsLookup } from "node:dns/promises";
import type nodeHttp from "node:http";
import type nodeHttps from "node:https";
import type { Readable as NodeReadable } from "node:stream";

export const lookup: typeof dnsLookup | null = null;
export const http: typeof nodeHttp | null = null;
export const https: typeof nodeHttps | null = null;
export const Readable = null as unknown as typeof NodeReadable;

const IPV4 =
	/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** `node:net`'s `isIP`: 4, 6 or 0. */
export function isIP(input: string): number {
	if (IPV4.test(input)) {
		return 4;
	}
	if (
		input.includes(":") &&
		/^[0-9a-fA-F:.]+$/.test(input) &&
		URL.canParse(`http://[${input}]/`)
	) {
		return 6;
	}
	return 0;
}

export const platformFetch = (
	url: URL,
	init: RequestInit,
): Promise<Response> => {
	const headers = new Headers(init.headers);
	headers.delete("cookie");
	return fetch(url, {
		method: init.method ?? "GET",
		headers,
		body: typeof init.body === "string" ? init.body : undefined,
		signal: init.signal,
		redirect: "manual",
	});
};
