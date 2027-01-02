import { beforeEach, describe, expect, it, vi } from "vitest";

// The real `safeFetch` resolves the hostname to prove it is public, which no
// test fixture host does. The SSRF guard has its own suite
// (`server/safe-fetch.test.ts`); here it is a pass-through that records the
// URL the client built.
const calls: Array<{ url: string; init: RequestInit }> = [];
vi.mock("#lib/server/safe-fetch.js", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/server/safe-fetch.js")>()),
	safeFetch: (url: string, fetchImpl: typeof fetch, init: RequestInit = {}) => {
		calls.push({ url, init });
		return fetchImpl(url, init);
	},
}));

import { MemoryCache } from "#lib/services/cache.service.js";
import { AddonClient } from "./client.ts";
import { AddonRegistry, type InstalledAddon } from "./registry.ts";
import type { AddonManifest, Meta } from "./types.ts";

function manifest(over: Partial<AddonManifest> = {}): AddonManifest {
	return {
		id: "org.one",
		name: "One",
		version: "1.0.0",
		types: ["movie", "series"],
		resources: ["catalog", "meta", "stream", "subtitles"],
		catalogs: [{ type: "movie", id: "top", name: "Popular" }],
		...over,
	};
}

function installed(over: Partial<InstalledAddon> = {}): InstalledAddon {
	return {
		url: "https://one.example/manifest.json",
		name: null,
		enabled: true,
		sortOrder: 0,
		baseUrl: "https://one.example",
		manifest: manifest(),
		...over,
	};
}

/** Marks a route whose value the stub should throw rather than serve. */
class Thrown {
	constructor(readonly value: unknown) {}
}

/** A fetch that answers each URL from `routes`, matched by substring. */
function fetchStub(
	routes: Array<[match: string, body: unknown, status?: number]>,
): typeof fetch {
	return (async (url: string) => {
		const hit = routes.find(([match]) => url.includes(match));
		if (!hit) {
			return new Response("{}", { status: 404 });
		}
		const [, body, status = 200] = hit;
		if (body instanceof Thrown) {
			throw body.value;
		}
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
}

function client(
	addons: InstalledAddon[],
	fetchImpl: typeof fetch,
): AddonClient {
	return new AddonClient(new AddonRegistry(addons), fetchImpl);
}

beforeEach(() => {
	calls.length = 0;
});

describe("getCatalog", () => {
	it("drops a title the catalog lists twice", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"/catalog/movie/top.json",
					{
						metas: [
							{ id: "tt1", type: "movie", name: "A" },
							{ id: "tt1", type: "movie", name: "A again" },
						],
					},
				],
			]),
		).getCatalog({ type: "movie", id: "top" });

		expect(result?.metas.map((meta) => meta.name)).toEqual(["A"]);
	});

	it("builds the resource URL and normalizes the metas", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"/catalog/movie/top.json",
					{
						metas: [
							{ id: "tt1", type: "movie", name: "A", genres: "Sci-Fi, Drama" },
							{ id: "tt2", type: "movie", name: "B", genres: ["Drama", 7] },
							{ id: "tt3", type: "movie", name: "C" },
						],
					},
				],
			]),
		).getCatalog({ type: "movie", id: "top" });

		expect(calls[0].url).toBe("https://one.example/catalog/movie/top.json");
		expect(result?.metas.map((meta) => meta.genres)).toEqual([
			["Sci-Fi", "Drama"],
			["Drama"],
			[],
		]);
		expect(result?.from.addon.manifest.id).toBe("org.one");
	});

	it("appends search / genre / skip as an extra segment, dropping empties", async () => {
		await client(
			[installed()],
			fetchStub([["/catalog/", { metas: [] }]]),
		).getCatalog({
			type: "movie",
			id: "top",
			search: "blade runner",
			genre: "Drama",
			skip: 100,
		});

		expect(calls[0].url).toBe(
			"https://one.example/catalog/movie/top/search=blade%20runner&genre=Drama&skip=100.json",
		);
	});

	it("targets a named addon when one is given", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const result = await client(
			[installed(), two],
			fetchStub([["two.example", { metas: [] }]]),
		).getCatalog({ type: "movie", id: "top" }, "org.two");

		expect(calls[0].url).toContain("two.example");
		expect(result?.from.addon.manifest.id).toBe("org.two");
	});

	it("returns null when no addon serves that catalog", async () => {
		expect(
			await client([installed()], fetchStub([])).getCatalog({
				type: "series",
				id: "missing",
			}),
		).toBeNull();
		expect(calls).toHaveLength(0);
	});

	it("tolerates a response with no metas array", async () => {
		const result = await client(
			[installed()],
			fetchStub([["/catalog/", { unexpected: true }]]),
		).getCatalog({ type: "movie", id: "top" });
		expect(result?.metas).toEqual([]);
	});

	it("fetches unlisted source catalogs on a named addon only when allowUnlisted is set", async () => {
		const noCatalogResource = installed({
			baseUrl: "https://meta-only.example",
			manifest: manifest({ id: "org.meta", resources: ["meta"] }),
		});
		const c = client(
			[installed(), noCatalogResource],
			fetchStub([
				[
					"one.example/catalog/movie/mdblist.70658.json",
					{ metas: [{ id: "tt9", type: "movie", name: "Netflix Pick" }] },
				],
			]),
		);

		expect(
			await c.getCatalog({ type: "movie", id: "mdblist.70658" }, "org.one"),
		).toBeNull();
		expect(
			await c.getCatalog(
				{ type: "movie", id: "mdblist.70658", allowUnlisted: true },
				"missing",
			),
		).toBeNull();
		expect(
			await c.getCatalog(
				{ type: "movie", id: "mdblist.70658", allowUnlisted: true },
				"org.meta",
			),
		).toBeNull();

		const result = await c.getCatalog(
			{ type: "movie", id: "mdblist.70658", allowUnlisted: true },
			"org.one",
		);
		expect(result?.metas).toEqual([
			{ id: "tt9", type: "movie", name: "Netflix Pick", genres: [] },
		]);
		expect(result?.from.catalog).toEqual({
			type: "movie",
			id: "mdblist.70658",
		});
	});
});

describe("getMeta", () => {
	it("keeps the first provider (registry order) that returns a meta", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const result = await client(
			[installed(), two],
			fetchStub([
				["one.example", { meta: null }],
				["two.example", { meta: { id: "tt1", type: "movie", name: "B" } }],
			]),
		).getMeta("movie", "tt1");

		expect(result?.meta.name).toBe("B");
		expect(result?.addon.manifest.id).toBe("org.two");
	});

	it("skips a provider that threw", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const result = await client(
			[installed(), two],
			fetchStub([
				["one.example", {}, 500],
				["two.example", { meta: { id: "tt1", type: "movie", name: "B" } }],
			]),
		).getMeta("movie", "tt1");

		expect(result?.addon.manifest.id).toBe("org.two");
	});

	it("answers from the first provider without waiting on a slower, lower-priority one", async () => {
		const slow = installed({
			baseUrl: "https://slow.example",
			manifest: manifest({ id: "org.slow", name: "Slow" }),
		});
		let slowStarted = false;
		const fetchImpl = (async (url: string) => {
			if (url.includes("slow.example")) {
				slowStarted = true;
				return await new Promise<Response>(() => {});
			}
			return new Response(
				JSON.stringify({ meta: { id: "tt1", type: "movie", name: "A" } }),
			);
		}) as unknown as typeof fetch;
		// Resolves at all only because the pending lower-priority call is not awaited.
		const result = await client([installed(), slow], fetchImpl).getMeta(
			"movie",
			"tt1",
		);
		expect(result?.addon.manifest.id).toBe("org.one");
		expect(slowStarted).toBe(true);
	});

	it("drops repeated episode ids, keeping the first", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"one.example",
					{
						meta: {
							id: "tt1",
							type: "series",
							name: "A",
							videos: [
								{ id: "tt1:1:1", title: "Pilot", season: 1, episode: 1 },
								{ id: "tt1:1:2", title: "Two", season: 1, episode: 2 },
								{ id: "tt1:1:1", title: "Dupe", season: 1, episode: 1 },
							],
						},
					},
				],
			]),
		).getMeta("series", "tt1");

		expect(result?.meta.videos?.map((video) => video.title)).toEqual([
			"Pilot",
			"Two",
		]);
	});

	// Regression: the player's pause overlay showed no year for these addons.
	it.each([
		[{ releaseInfo: "2016–2024", year: "1999" }, "2016–2024"],
		[{ releaseInfo: "", year: 2016 }, "2016"],
		[{ released: "2016-11-18T00:00:00.000Z" }, "2016"],
		[{ released: "soon" }, undefined],
		[{}, undefined],
	])("reads the year of %j", async (fields, expected) => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"one.example",
					{ meta: { id: "tt1", type: "movie", name: "A", ...fields } },
				],
			]),
		).getMeta("movie", "tt1");
		expect(result?.meta.releaseInfo).toBe(expected);
	});

	it("finds an episode only a lower-priority addon names", async () => {
		const two = installed({
			url: "https://two.example/manifest.json",
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const wrong = installed({
			url: "https://wrong.example/manifest.json",
			baseUrl: "https://wrong.example",
			manifest: manifest({ id: "org.wrong", name: "Wrong" }),
		});
		const meta = (id: string, name: string) => ({
			meta: {
				id,
				type: "series",
				name: "A",
				videos: [{ id: `${id}:1:1`, name, season: 1, episode: 1 }],
			},
		});
		const addons = client(
			[installed(), wrong, two],
			fetchStub([
				["one.example", { meta: { id: "tt1", type: "series", name: "A" } }],
				["wrong.example", meta("tt2", "Another show")],
				["two.example", meta("tt1", "Pilot")],
			]),
		);
		const found = await addons.findVideo("series", "tt1", () => true);
		expect(found?.title).toBe("Pilot");
		expect(await addons.findVideo("series", "tt1", () => false)).toBeNull();
	});

	it("drops repeated trailers, cast and genres", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"one.example",
					{
						meta: {
							id: "tt1",
							type: "series",
							name: "A",
							genres: ["Comedy", "Comedy", "Animation"],
							cast: ["Dan Castellaneta", "Dan Castellaneta"],
							trailerStreams: [
								{ title: "One", ytId: "abc" },
								{ title: "Again", ytId: "abc" },
								{ title: "No id" },
							],
						},
					},
				],
			]),
		).getMeta("series", "tt1");

		expect(result?.meta.genres).toEqual(["Comedy", "Animation"]);
		expect(result?.meta.cast).toEqual(["Dan Castellaneta"]);
		expect(result?.meta.trailerStreams).toEqual([
			{ title: "One", ytId: "abc" },
		]);
	});

	describe("a meta for a different title", () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const remake = { id: "tt1267295", type: "series", name: "Remake" };

		it("loses to a lower-priority provider that matches, and is logged", async () => {
			const warn = vi.fn();
			const result = await new AddonClient(
				new AddonRegistry([installed(), two]),
				fetchStub([
					["one.example", { meta: remake }],
					[
						"two.example",
						{ meta: { id: "tt0213338", type: "series", name: "Bebop" } },
					],
				]),
				{ logger: { warn } },
			).getMeta("series", "tt0213338");
			expect(result?.meta.name).toBe("Bebop");
			expect(result?.addon.manifest.id).toBe("org.two");
			expect(warn).toHaveBeenCalledWith(
				expect.any(String),
				expect.objectContaining({ addon: "org.one", got: "tt1267295" }),
			);
		});

		it("checks imdb_id when the id is in another scheme", async () => {
			const result = await client(
				[installed(), two],
				fetchStub([
					[
						"one.example",
						{ meta: { ...remake, id: "tmdb:1", imdb_id: "tt1267295" } },
					],
					[
						"two.example",
						{ meta: { id: "tmdb:2", type: "series", name: "B" } },
					],
				]),
			).getMeta("series", "tt0213338");
			expect(result?.addon.manifest.id).toBe("org.two");
		});

		it("compares tmdb / kitsu ids too", async () => {
			const result = await client(
				[installed(), two],
				fetchStub([
					[
						"one.example",
						{ meta: { id: "kitsu:2", type: "series", name: "A" } },
					],
					[
						"two.example",
						{ meta: { id: "kitsu:1", type: "series", name: "B" } },
					],
				]),
			).getMeta("series", "kitsu:1");
			expect(result?.addon.manifest.id).toBe("org.two");
		});

		it("is still returned when nobody has better", async () => {
			const result = await client(
				[installed(), two],
				fetchStub([
					["one.example", { meta: remake }],
					["two.example", { meta: null }],
				]),
			).getMeta("series", "tt0213338");
			expect(result?.meta.name).toBe("Remake");
			expect(result?.addon.manifest.id).toBe("org.one");
		});

		it("doesn't count a meta with no comparable id as a mismatch", async () => {
			const result = await client(
				[installed(), two],
				fetchStub([
					[
						"one.example",
						{ meta: { id: "custom-1", type: "series", name: "A" } },
					],
					[
						"two.example",
						{ meta: { id: "tt0213338", type: "series", name: "B" } },
					],
				]),
			).getMeta("series", "tt0213338");
			expect(result?.addon.manifest.id).toBe("org.one");
		});

		it("ignores ids of a scheme the request doesn't use", async () => {
			const result = await client(
				[installed()],
				fetchStub([["one.example", { meta: remake }]]),
			).getMeta("series", "custom:5");
			expect(result?.meta.name).toBe("Remake");
		});
	});

	it("returns null when nobody has it", async () => {
		expect(
			await client(
				[installed()],
				fetchStub([["/meta/", { meta: null }]]),
			).getMeta("movie", "tt1"),
		).toBeNull();
	});

	it("reads cast / director / writer out of links when the flat fields are empty", async () => {
		const meta: Meta = {
			id: "tt1",
			type: "movie",
			name: "A",
			links: [
				{ name: "  Ana ", category: "Cast", url: "stremio:///search" },
				{ name: "Ridley", category: "directors", url: "stremio:///search" },
				{ name: "Hampton", category: "Writers", url: "stremio:///search" },
				{ name: "", category: "Cast", url: "stremio:///search" },
				{ name: "Sci-Fi", category: "Genres", url: "stremio:///search" },
			],
		};
		const result = await client(
			[installed()],
			fetchStub([["/meta/", { meta }]]),
		).getMeta("movie", "tt1");

		expect(result?.meta.cast).toEqual(["Ana"]);
		expect(result?.meta.director).toEqual(["Ridley"]);
		expect(result?.meta.writer).toEqual(["Hampton"]);
	});

	it("prefers the flat fields, splitting a comma string", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "tt1",
							type: "movie",
							name: "A",
							cast: "Ana, Ryan",
							director: ["Denis"],
							writer: ["Hampton"],
							links: [{ name: "Nobody", category: "Cast", url: "x" }],
						},
					},
				],
			]),
		).getMeta("movie", "tt1");

		expect(result?.meta.cast).toEqual(["Ana", "Ryan"]);
		expect(result?.meta.director).toEqual(["Denis"]);
		expect(result?.meta.writer).toEqual(["Hampton"]);
	});

	it("normalizes app_extras cast/crew and derives flat cast when absent", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "tt0071154",
							type: "movie",
							name: "Appassionata",
							app_extras: {
								cast: [
									{
										name: "Keanu Reeves",
										character: "Jack Traven",
										photo:
											"https://image.tmdb.org/t/p/w276_and_h350_face/reeves.jpg",
										tmdbId: 6384,
									},
									{
										name: "Keanu Reeves",
										character: "Duplicate",
										tmdbId: 6384,
									},
									{
										name: "Bad Photo",
										photo: "javascript:alert(1)",
										tmdbId: -1,
									},
									null as never,
									{ name: "   " },
								],
								directors: [{ name: "Gianluigi Calderone", tmdbId: 592_210 }],
								writers: [{ name: "Graham Yost", tmdbId: 123 }],
							},
							credits: [
								{ id: "tt0111257", type: "movie", name: "Speed" },
								{ id: "tt0111257", type: "movie", name: "Speed" },
							],
						},
					},
				],
			]),
		).getMeta("movie", "tt0071154");

		expect(result?.meta.cast).toEqual(["Keanu Reeves", "Bad Photo"]);
		expect(result?.meta.director).toEqual(["Gianluigi Calderone"]);
		expect(result?.meta.writer).toEqual(["Graham Yost"]);
		expect(result?.meta.credits).toHaveLength(1);
		expect(result?.meta.app_extras?.cast).toEqual([
			{
				name: "Keanu Reeves",
				character: "Jack Traven",
				photo: "https://image.tmdb.org/t/p/w276_and_h350_face/reeves.jpg",
				tmdbId: 6384,
			},
			{
				name: "Bad Photo",
				character: null,
				photo: null,
				tmdbId: null,
			},
		]);

		const emptyExtras = await client(
			[installed()],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "tt2",
							type: "movie",
							name: "Empty Extras",
							app_extras: { cast: [], directors: [], writers: [] },
						},
					},
				],
			]),
		).getMeta("movie", "tt2");
		expect(emptyExtras?.meta.cast).toEqual([]);
		expect(emptyExtras?.meta.director).toEqual([]);
		expect(emptyExtras?.meta.writer).toEqual([]);
	});

	it("normalizes episodes: name→title, number→episode, imdbRating→rating", async () => {
		const result = await client(
			[installed()],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "tt1",
							type: "series",
							name: "S",
							videos: [
								{ id: "1", name: "Pilot", number: 1, imdbRating: 8.4 },
								{ id: "2", episode: 2, description: "d", firstAired: "2020" },
								{ id: "3", rating: "0" },
							],
						},
					},
				],
			]),
		).getMeta("series", "tt1");

		const videos = result?.meta.videos ?? [];
		expect(videos[0]).toMatchObject({
			title: "Pilot",
			episode: 1,
			rating: "8.4",
		});
		expect(videos[1]).toMatchObject({
			title: "Episode 2",
			overview: "d",
			released: "2020",
		});
		expect(videos[2]).toMatchObject({ title: "Episode", rating: undefined });
	});

	it("normalizes and deduplicates collection.sources while dropping malformed entries", async () => {
		const addon = installed({
			manifest: manifest({ types: ["movie", "collection"] }),
		});
		const result = await client(
			[addon],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "aiom.collection:1",
							type: "collection",
							name: "Netflix",
							collection: {
								sources: [
									null,
									{ type: "", catalogId: "bad" },
									{
										type: "movie",
										catalogId: "  mdblist.70658 ",
										name: " Top Movies ",
									},
									{ type: "movie", catalogId: "mdblist.70658", name: "Dup" },
									{ type: "series", catalogId: "mdblist.70651" },
								],
							},
						},
					},
				],
			]),
		).getMeta("collection", "aiom.collection:1");

		expect(result?.meta.collection).toEqual({
			sources: [
				{ type: "movie", catalogId: "mdblist.70658", name: "Top Movies" },
				{ type: "series", catalogId: "mdblist.70651" },
			],
		});

		const emptyCollection = await client(
			[addon],
			fetchStub([
				[
					"/meta/",
					{
						meta: {
							id: "aiom.collection:2",
							type: "collection",
							name: "Empty",
							collection: { sources: "bad" },
						},
					},
				],
			]),
		).getMeta("collection", "aiom.collection:2");
		expect(emptyCollection?.meta.collection).toBeUndefined();
	});
});

describe("getStreams", () => {
	it("stamps every stream with the addon that served it", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const { streams, errors } = await client(
			[installed(), two],
			fetchStub([
				["one.example", { streams: [{ url: "https://a/1" }] }],
				["two.example", { streams: [{ url: "https://b/2" }] }],
			]),
		).getStreams("movie", "tt1");

		expect(errors).toEqual([]);
		expect(streams).toEqual([
			{ url: "https://a/1", addonId: "org.one", addonName: "One" },
			{ url: "https://b/2", addonId: "org.two", addonName: "Two" },
		]);
	});

	it("collects a failing addon as an error instead of failing the fan-out", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const { streams, errors } = await client(
			[installed(), two],
			fetchStub([
				["one.example", {}, 503],
				["two.example", { streams: [{ url: "https://b/2" }] }],
			]),
		).getStreams("movie", "tt1");

		expect(streams).toHaveLength(1);
		expect(errors).toEqual([
			{
				addonUrl: "https://one.example/manifest.json",
				addonName: "One",
				resource: "stream",
				reason: 503,
			},
		]);
	});

	it("reports a code, never the transport's own text", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const { errors } = await client(
			[installed(), two],
			fetchStub([
				[
					"one.example",
					new Thrown(new DOMException("aborted", "TimeoutError")),
				],
				["two.example", new Thrown("not an error")],
			]),
		).getStreams("movie", "tt1");

		expect(errors.map((entry) => entry.reason)).toEqual(
			expect.arrayContaining(["timeout", "unreachable"]),
		);
	});

	it("hides a connection error and an oversized answer behind codes", async () => {
		const two = installed({
			baseUrl: "https://two.example",
			manifest: manifest({ id: "org.two", name: "Two" }),
		});
		const oversized = (async (url: string) =>
			url.includes("two.example")
				? new Response("{}", {
						headers: { "content-length": String(6 * 1024 * 1024) },
					})
				: Promise.reject(
						new Error("connect ECONNREFUSED 10.0.0.1:22"),
					)) as unknown as typeof fetch;
		const { errors } = await client([installed(), two], oversized).getStreams(
			"movie",
			"tt1",
		);

		expect(new Set(errors.map((entry) => entry.reason))).toEqual(
			new Set(["invalid", "unreachable"]),
		);
		expect(JSON.stringify(errors)).not.toMatch(/ECONNREFUSED|10\.0\.0\.1/);
	});

	it("asks nobody when no addon serves the type", async () => {
		const narrow = installed({
			manifest: manifest({
				resources: [{ name: "stream", types: ["series"] }],
			}),
		});
		const { streams, errors } = await client(
			[narrow],
			fetchStub([]),
		).getStreams("movie", "tt1");
		expect(streams).toEqual([]);
		expect(errors).toEqual([]);
		expect(calls).toHaveLength(0);
	});
});

describe("getStreams fresh", () => {
	it("asks past the addon's caches only when told to", async () => {
		const stub = fetchStub([["/stream/", { streams: [] }]]);
		await client([installed()], stub).getStreams("movie", "tt1");
		await client([installed()], stub).getStreams("movie", "tt1", true);

		expect(calls[0].url).toBe("https://one.example/stream/movie/tt1.json");
		expect(calls[0].init.headers).toEqual({ accept: "application/json" });
		expect(calls[1].url).toMatch(
			/^https:\/\/one\.example\/stream\/movie\/tt1\.json\?nocache=\d+$/,
		);
		expect(calls[1].init.headers).toEqual({
			accept: "application/json",
			"cache-control": "no-cache",
			pragma: "no-cache",
		});
	});
});

describe("getSubtitles", () => {
	it("stamps the source and forwards the extra segment", async () => {
		const { subtitles } = await client(
			[installed()],
			fetchStub([
				[
					"/subtitles/",
					{ subtitles: [{ id: "s1", url: "https://s/1", lang: "eng" }] },
				],
			]),
		).getSubtitles("movie", "tt1", { videoHash: "abc" });

		expect(calls[0].url).toBe(
			"https://one.example/subtitles/movie/tt1/videoHash=abc.json",
		);
		expect(subtitles[0]).toMatchObject({ id: "s1", addonId: "org.one" });
	});
});

describe("getAddonCatalog", () => {
	const withDirectory = installed({
		manifest: manifest({
			resources: ["addon_catalog"],
			addonCatalogs: [{ type: "all", id: "community" }],
		}),
	});

	it("returns null when that catalog is not advertised", async () => {
		expect(
			await client([withDirectory], fetchStub([])).getAddonCatalog(
				"org.one",
				"all",
				"nope",
			),
		).toBeNull();
	});

	it("drops entries missing a transport URL, an id or a name", async () => {
		const result = await client(
			[withDirectory],
			fetchStub([
				[
					"/addon_catalog/",
					{
						addons: [
							null,
							"a string",
							{ manifest: { id: "a", name: "A" } },
							{ transportUrl: "", manifest: { id: "a", name: "A" } },
							{ transportUrl: "https://x/manifest.json" },
							{
								transportUrl: "https://x/manifest.json",
								manifest: { name: "A" },
							},
							{
								transportUrl: "https://x/manifest.json",
								manifest: { id: "a" },
							},
							{
								transportUrl: "https://ok/manifest.json",
								manifest: {
									id: "org.ok",
									name: "Ok",
									version: "1.2.0",
									description: 42,
									logo: "https://logo",
									types: ["movie", 7, "movie"],
									resources: [
										"catalog",
										{ name: "stream", types: ["movie"] },
										"catalog",
										7,
										null,
									],
								},
							},
						],
					},
				],
			]),
		).getAddonCatalog("org.one", "all", "community");

		expect(result?.addons).toEqual([
			{
				transportUrl: "https://ok/manifest.json",
				manifest: {
					id: "org.ok",
					name: "Ok",
					version: "1.2.0",
					description: undefined,
					logo: "https://logo",
					types: ["movie"],
					resources: ["catalog", "stream"],
				},
			},
		]);
	});

	it("keeps one entry per transport URL", async () => {
		const entry = {
			transportUrl: "https://ok/manifest.json",
			manifest: { id: "org.ok", name: "Ok" },
		};
		const result = await client(
			[withDirectory],
			fetchStub([["/addon_catalog/", { addons: [entry, entry] }]]),
		).getAddonCatalog("org.one", "all", "community");
		expect(result?.addons).toHaveLength(1);
	});

	it("defaults types to an empty list when the manifest omits them", async () => {
		const result = await client(
			[withDirectory],
			fetchStub([
				[
					"/addon_catalog/",
					{
						addons: [
							{
								transportUrl: "https://ok/manifest.json",
								manifest: {
									id: "org.ok",
									name: "Ok",
									description: "A directory",
								},
							},
						],
					},
				],
			]),
		).getAddonCatalog("org.one", "all", "community");

		expect(result?.addons[0].manifest).toMatchObject({
			description: "A directory",
			types: [],
		});
	});
});

describe("caching", () => {
	function cachedClient(fetchImpl: typeof fetch, cache = new MemoryCache()) {
		return new AddonClient(new AddonRegistry([installed()]), fetchImpl, {
			cache,
		});
	}

	it("keeps catalog, meta and subtitle answers", async () => {
		const fetchImpl = vi.fn(
			fetchStub([
				["/catalog/", { metas: [{ id: "tt1", type: "movie", name: "One" }] }],
				["/meta/", { meta: { id: "tt1", type: "movie", name: "One" } }],
				["/subtitles/", { subtitles: [] }],
			]),
		);
		const addons = cachedClient(fetchImpl);
		for (let round = 0; round < 2; round++) {
			await addons.getCatalog({ type: "movie", id: "top" });
			await addons.getMeta("movie", "tt1");
			await addons.getSubtitles("movie", "tt1");
		}
		expect(fetchImpl).toHaveBeenCalledTimes(3);
	});

	it("never keeps a stream list", async () => {
		const fetchImpl = vi.fn(
			fetchStub([["/stream/", { streams: [{ url: "https://a/1" }] }]]),
		);
		const addons = cachedClient(fetchImpl);
		await addons.getStreams("movie", "tt1");
		await addons.getStreams("movie", "tt1");
		expect(fetchImpl).toHaveBeenCalledTimes(2);
	});

	it("follows the addon's Cache-Control", async () => {
		vi.useFakeTimers();
		try {
			let header = "no-store";
			const fetchImpl = vi.fn(
				async () =>
					new Response(JSON.stringify({ metas: [] }), {
						headers: { "cache-control": header },
					}),
			) as unknown as typeof fetch;
			const addons = cachedClient(fetchImpl);
			const catalog = () => addons.getCatalog({ type: "movie", id: "top" });

			await catalog();
			await catalog();
			expect(fetchImpl).toHaveBeenCalledTimes(2);

			header = "public, max-age=30";
			await catalog();
			await catalog();
			expect(fetchImpl).toHaveBeenCalledTimes(3);
			vi.advanceTimersByTime(30_000);
			await catalog();
			expect(fetchImpl).toHaveBeenCalledTimes(4);
		} finally {
			vi.useRealTimers();
		}
	});
});
