import { describe, expect, it, vi } from "vitest";
import { AddonClient, AddonRegistry } from "#lib/addons/index.js";
import { MemoryCache } from "#lib/services/cache.service.js";
import { pullPersonDetail, searchPeople } from "./person-data.ts";

// `safeFetch` resolves each host before the injected fetch runs; answer with a
// public address so these tests never depend on the machine's DNS.
vi.mock("node:dns/promises", () => ({
	lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));

describe("person-data", () => {
	it("returns empty array for blank queries", async () => {
		expect(await searchPeople("   ")).toEqual([]);
	});

	it("resolves person search via Wikidata when no TMDB key is set and enriches photo from addon", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("wbsearchentities")) {
				return new Response(JSON.stringify({ search: [{ id: "Q43416" }] }), {
					status: 200,
				});
			}
			if (url.includes("wbgetentities")) {
				return new Response(
					JSON.stringify({
						entities: {
							Q43416: {
								labels: { en: { value: "Keanu Reeves" } },
								descriptions: { en: { value: "Canadian actor" } },
								claims: {
									P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
								},
							},
						},
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const client = {
			getMeta: vi.fn(async () => ({
				meta: {
					id: "tmdb:6384",
					type: "person",
					name: "Keanu Reeves",
					poster: "https://image.tmdb.org/t/p/h632/reeves.jpg",
				},
				addon: {
					url: "https://addon.example/manifest.json",
					name: "AIOMetadata",
					enabled: true,
					sortOrder: 0,
					baseUrl: "https://addon.example",
					manifest: {
						id: "aio-metadata",
						version: "1.0.0",
						name: "AIOMetadata",
						types: ["person"],
						resources: ["meta" as const],
						catalogs: [],
					},
				},
			})),
		};

		const hits = await searchPeople("Keanu Reeves", {
			client,
			cache: new MemoryCache(),
			fetchImpl,
		});

		expect(hits).toEqual([
			{
				id: "tmdb:6384",
				tmdbId: 6384,
				name: "Keanu Reeves",
				photo: "https://image.tmdb.org/t/p/h632/reeves.jpg",
				knownFor: "Canadian actor",
			},
		]);
		expect(client.getMeta).toHaveBeenCalledWith("person", "tmdb:6384");
	});

	it("searches TMDB with bearer tokens and falls back to Wikidata + Wikipedia portrait", async () => {
		const fetchImpl = vi.fn(
			async (input: string | URL | Request, init?: RequestInit) => {
				const url = String(input);
				if (url.includes("/search/person")) {
					const auth = (init?.headers as Record<string, string> | undefined)
						?.authorization;
					expect(auth).toBe("Bearer header.payload.sig");
					return new Response(
						JSON.stringify({
							results: [
								{
									id: 6384,
									name: "Keanu Reeves",
									profile_path: "/reeves.jpg",
									known_for_department: "Acting",
								},
							],
						}),
						{ status: 200 },
					);
				}
				return new Response(null, { status: 404 });
			},
		) as unknown as typeof fetch;

		const hits = await searchPeople("Keanu Reeves", {
			tmdbApiKey: "header.payload.sig",
			fetchImpl,
		});
		expect(hits).toHaveLength(1);
		expect(hits[0]?.id).toBe("tmdb:6384");

		const fallbackFetch = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/search/person")) {
				return new Response(JSON.stringify({ results: [] }), { status: 200 });
			}
			if (url.includes("wbsearchentities")) {
				return new Response(JSON.stringify({ search: [{ id: "Q43416" }] }), {
					status: 200,
				});
			}
			if (url.includes("wbgetentities")) {
				return new Response(
					JSON.stringify({
						entities: {
							Q43416: {
								labels: { en: { value: "Keanu Reeves" } },
								descriptions: { en: { value: "Canadian actor" } },
								claims: {
									P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
								},
							},
						},
					}),
					{ status: 200 },
				);
			}
			if (url.includes("wikipedia.org/api/rest_v1/page/summary")) {
				return new Response(
					JSON.stringify({
						type: "standard",
						description: "Canadian actor",
						extract: "Keanu Reeves is an actor.",
						thumbnail: { source: "https://wiki.example/reeves.jpg" },
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 500 });
		}) as unknown as typeof fetch;

		const fallbackHits = await searchPeople("Keanu Reeves", {
			tmdbApiKey: "v3key",
			client: { getMeta: vi.fn(async () => null) },
			fetchImpl: fallbackFetch,
		});
		expect(fallbackHits[0]?.photo).toBe("https://wiki.example/reeves.jpg");
	});

	it("handles failed search requests gracefully", async () => {
		const fetchImpl = vi.fn(async () => {
			throw new Error("offline");
		}) as unknown as typeof fetch;
		expect(
			await searchPeople("Nobody", {
				tmdbApiKey: "v3key",
				cache: new MemoryCache(),
				fetchImpl,
			}),
		).toEqual([]);
	});

	it("pulls person details from TMDB including English biography fallback", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/person/6384/combined_credits")) {
				return new Response(
					JSON.stringify({
						cast: [
							{
								id: 1637,
								media_type: "movie",
								title: "Speed",
								poster_path: "/speed.jpg",
								release_date: "1994-06-10",
							},
						],
						crew: [],
					}),
					{ status: 200 },
				);
			}
			if (url.includes("/person/6384") && url.includes("language=fr-FR")) {
				return new Response(
					JSON.stringify({
						id: 6384,
						name: "Keanu Reeves",
						biography: "",
						birthday: "1964-09-02",
						place_of_birth: "Beirut, Lebanon",
						profile_path: "/reeves.jpg",
						known_for_department: "Acting",
					}),
					{ status: 200 },
				);
			}
			if (url.includes("/person/6384") && url.includes("language=en")) {
				return new Response(
					JSON.stringify({
						id: 6384,
						biography: "Canadian actor.",
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const detail = await pullPersonDetail({
			id: "tmdb:6384",
			deps: {
				tmdbApiKey: "test-tmdb-key",
				language: "fr-FR",
				cache: new MemoryCache(),
				fetchImpl,
			},
		});

		expect(detail).toMatchObject({
			id: "tmdb:6384",
			tmdbId: 6384,
			name: "Keanu Reeves",
			biography: "Canadian actor.",
			birthday: "1964-09-02",
			placeOfBirth: "Beirut, Lebanon",
			knownFor: "Acting",
		});
		expect(detail?.movieCredits).toHaveLength(1);
		expect(detail?.movieCredits[0]?.name).toBe("Speed");
	});

	it("resolves name routes via searchPeople and falls back to Wikipedia summary", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("wbsearchentities")) {
				return new Response(JSON.stringify({ search: [] }), { status: 200 });
			}
			if (url.includes("wikipedia.org/api/rest_v1/page/summary")) {
				if (url.includes("Not%20A%20Person")) {
					return new Response(
						JSON.stringify({
							type: "standard",
							description: "River in France",
							extract: "A short river.",
						}),
						{ status: 200 },
					);
				}
				return new Response(
					JSON.stringify({
						type: "standard",
						description: "American filmmaker",
						extract: "Known for independent films.",
						thumbnail: { source: "https://wiki.example/person.jpg" },
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const wikiPerson = await pullPersonDetail({
			id: "name:Jane Doe",
			deps: { cache: new MemoryCache(), fetchImpl },
		});
		expect(wikiPerson).toMatchObject({
			id: "name:Jane Doe",
			name: "Jane Doe",
			biography: "Known for independent films.",
			profilePhoto: "https://wiki.example/person.jpg",
		});

		expect(
			await pullPersonDetail({
				id: "name:Not A Person",
				deps: { cache: new MemoryCache(), fetchImpl },
			}),
		).toBeNull();
	});

	it("handles rejecting client/TMDB/Wikidata calls and enriches partial addon details via Wikipedia", async () => {
		const wikiFailFetch = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("wbsearchentities")) {
				return new Response(JSON.stringify({ search: [{ id: "Q43416" }] }), {
					status: 200,
				});
			}
			if (url.includes("wbgetentities")) {
				return new Response(null, { status: 500 });
			}
			return new Response(null, { status: 500 });
		}) as unknown as typeof fetch;
		expect(
			await searchPeople("Keanu Reeves", {
				cache: new MemoryCache(),
				fetchImpl: wikiFailFetch,
			}),
		).toEqual([]);

		// Addon getMeta rejects during searchPeople -> falls back cleanly
		const wikiPhotoFetch = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("wbsearchentities")) {
				return new Response(JSON.stringify({ search: [{ id: "Q43416" }] }), {
					status: 200,
				});
			}
			if (url.includes("wbgetentities")) {
				return new Response(
					JSON.stringify({
						entities: {
							Q43416: {
								labels: { en: { value: "Keanu Reeves" } },
								descriptions: { en: { value: "Canadian actor" } },
								claims: {
									P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
								},
							},
						},
					}),
					{ status: 200 },
				);
			}
			if (url.includes("wikipedia.org/api/rest_v1/page/summary")) {
				return new Response(
					JSON.stringify({
						type: "standard",
						description: "Canadian actor",
						extract: "Keanu Reeves bio.",
						thumbnail: { source: "https://wiki.example/keanu.jpg" },
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		}) as unknown as typeof fetch;

		const hits = await searchPeople("Keanu Reeves", {
			client: {
				getMeta: vi.fn(async () => {
					throw new Error("addon error");
				}),
			},
			fetchImpl: wikiPhotoFetch,
		});
		expect(hits[0]?.photo).toBe("https://wiki.example/keanu.jpg");

		// pullPersonDetail: addon returns bio-less detail while TMDB throws or returns empty id
		const emptyPersonFetch = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/person/6384/combined_credits")) {
				return new Response(JSON.stringify({ cast: [], crew: [] }), {
					status: 200,
				});
			}
			if (url.includes("/person/6384")) {
				return new Response(JSON.stringify({}), { status: 200 });
			}
			if (url.includes("wikipedia.org/api/rest_v1/page/summary")) {
				return new Response(
					JSON.stringify({
						type: "standard",
						description: "Canadian actor",
						extract: "Wiki biography.",
						thumbnail: { source: "https://wiki.example/keanu.jpg" },
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		}) as unknown as typeof fetch;

		const enriched = await pullPersonDetail({
			id: "tmdb:6384",
			deps: {
				tmdbApiKey: "v3key",
				cache: new MemoryCache(),
				fetchImpl: emptyPersonFetch,
				client: {
					getMeta: vi.fn(async () => ({
						addon: { manifest: { id: "aio", name: "AIO" } },
						meta: { id: "tmdb:6384", type: "person", name: "Keanu Reeves" },
					})) as never,
				},
			},
		});
		expect(enriched).toMatchObject({
			name: "Keanu Reeves",
			biography: "Wiki biography.",
			profilePhoto: "https://wiki.example/keanu.jpg",
		});

		const rejectedBoth = await pullPersonDetail({
			id: "tmdb:6384",
			deps: {
				tmdbApiKey: "v3key",
				fetchImpl: vi.fn(async () => {
					throw new Error("boom");
				}) as unknown as typeof fetch,
				client: {
					getMeta: vi.fn(async () => {
						throw new Error("addon boom");
					}),
				},
			},
		});
		expect(rejectedBoth).toBeNull();

		// When Wikidata finds match with no addon poster and no Wikipedia photo -> photo stays null
		expect(
			await searchPeople("Keanu Reeves", {
				client: {
					getMeta: vi.fn(async () => ({
						addon: {},
						meta: { id: "tmdb:6384", type: "person", name: "Keanu Reeves" },
					})) as never,
				},
				fetchImpl: vi.fn(async (input: string | URL | Request) => {
					const url = String(input);
					if (url.includes("wbsearchentities")) {
						return new Response(
							JSON.stringify({ search: [{ id: "Q43416" }] }),
							{
								status: 200,
							},
						);
					}
					if (url.includes("wbgetentities")) {
						return new Response(
							JSON.stringify({
								entities: {
									Q43416: {
										labels: { en: { value: "Keanu Reeves" } },
										claims: {
											P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
										},
									},
								},
							}),
							{ status: 200 },
						);
					}
					return new Response(null, { status: 404 });
				}) as unknown as typeof fetch,
			}),
		).toEqual([
			{
				id: "tmdb:6384",
				tmdbId: 6384,
				name: "Keanu Reeves",
				photo: null,
				knownFor: null,
			},
		]);

		// pullPersonDetail with name route resolving TMDB ID from searchPeople
		expect(
			await pullPersonDetail({
				id: "name:Keanu Reeves",
				deps: {
					tmdbApiKey: "v3key",
					fetchImpl: vi.fn(async (input: string | URL | Request) => {
						const url = String(input);
						if (url.includes("/search/person")) {
							return new Response(
								JSON.stringify({
									results: [{ id: 6384, name: "Keanu Reeves" }],
								}),
								{ status: 200 },
							);
						}
						if (url.includes("/person/6384/combined_credits")) {
							return new Response(JSON.stringify({ cast: [], crew: [] }), {
								status: 200,
							});
						}
						if (url.includes("/person/6384")) {
							return new Response(
								JSON.stringify({
									id: 6384,
									name: "Keanu Reeves",
									biography: "Bio",
									profile_path: "/k.jpg",
								}),
								{ status: 200 },
							);
						}
						return new Response(null, { status: 404 });
					}) as unknown as typeof fetch,
				},
			}),
		).toMatchObject({ tmdbId: 6384, name: "Keanu Reeves" });
	});

	it("keeps crew-only credits like Weapons when TMDB known_for_department is Acting", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/person/84833/combined_credits")) {
				return new Response(
					JSON.stringify({
						cast: [
							{
								id: 99_367,
								media_type: "movie",
								title: "Date and Switch",
								poster_path: "/date.jpg",
								release_date: "2014-02-14",
								character: "Greg",
							},
						],
						crew: [
							{
								id: 1_078_605,
								media_type: "movie",
								title: "Weapons",
								poster_path: "/weapons.jpg",
								release_date: "2025-08-04",
								department: "Directing",
								job: "Director",
							},
						],
					}),
					{ status: 200 },
				);
			}
			if (url.includes("/person/84833")) {
				return new Response(
					JSON.stringify({
						id: 84_833,
						name: "Zach Cregger",
						known_for_department: "Acting",
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const detail = await pullPersonDetail({
			id: "tmdb:84833",
			preferCrew: false,
			deps: {
				tmdbApiKey: "test-tmdb-key",
				cache: new MemoryCache(),
				fetchImpl,
			},
		});

		expect(detail?.movieCredits.map((m) => m.name)).toEqual([
			"Weapons",
			"Date and Switch",
		]);
		expect(detail?.movieCredits[0]?.roleLabel).toBe("Director");
		expect(detail?.movieCredits[1]?.roleLabel).toBe("Greg");
	});

	it("resolves full person details and filmography from an addon like AIOMetadata without a TMDB key", async () => {
		const getMeta = vi.fn(async () => ({
			addon: { manifest: { id: "aio-metadata", name: "AIOMetadata" } },
			meta: {
				id: "tmdb:500",
				type: "person",
				name: "Tom Cruise",
				description: "American actor and producer.",
				poster: "https://image.tmdb.org/t/p/h632/tom.jpg",
				birthday: "1962-07-03",
				birthPlace: "Syracuse, New York, USA",
				ids: { tmdb: "500", imdb: "nm0000129" },
				credits: [
					{
						id: "tt1745960",
						type: "movie",
						name: "Top Gun: Maverick",
						year: "2022",
						roleLabel: "Capt. Pete 'Maverick' Mitchell",
						creditKind: "cast" as const,
					},
				],
			},
		}));

		const detail = await pullPersonDetail({
			id: "tmdb:500",
			deps: {
				client: { getMeta } as never,
				tmdbApiKey: "",
				cache: new MemoryCache(),
			},
		});

		expect(getMeta).toHaveBeenCalledWith("person", "tmdb:500");
		expect(detail?.name).toBe("Tom Cruise");
		expect(detail?.placeOfBirth).toBe("Syracuse, New York, USA");
		expect(detail?.movieCredits.map((m) => m.name)).toEqual([
			"Top Gun: Maverick",
		]);
	});

	it("resolves actors via AIOMetadata people_search + app_extras without Wikidata or TMDB key", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/catalog/movie/people_search.people_search_movie/")) {
				return new Response(
					JSON.stringify({
						metas: [{ id: "tt1211837", type: "movie", name: "Doctor Strange" }],
					}),
					{ status: 200 },
				);
			}
			if (url.includes("/meta/movie/tt1211837.json")) {
				return new Response(
					JSON.stringify({
						meta: {
							id: "tt1211837",
							type: "movie",
							name: "Doctor Strange",
							app_extras: {
								cast: [
									{
										name: "Mads Mikkelsen",
										tmdbId: 1019,
										photo:
											"https://image.tmdb.org/t/p/w276_and_h350_face/mads.jpg",
									},
								],
							},
						},
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const registry = new AddonRegistry([
			{
				url: "http://192.168.1.50/manifest.json",
				name: "AIOMetadata",
				enabled: true,
				sortOrder: 0,
				baseUrl: "http://192.168.1.50",
				manifest: {
					id: "aio-metadata",
					version: "4.3.2",
					name: "AIOMetadata",
					types: ["movie", "person"],
					resources: ["catalog", "meta"],
					idPrefixes: ["tmdb:", "tt"],
					catalogs: [
						{
							id: "people_search.people_search_movie",
							type: "movie",
							name: "People Search",
							extra: [{ name: "search", isRequired: true }],
						},
					],
				},
			},
		]);
		const client = new AddonClient(registry, fetchImpl);

		const hits = await searchPeople("Mads Mikkelsen", {
			client,
			registry,
			fetchImpl,
			tmdbApiKey: "",
			cache: new MemoryCache(),
		});

		expect(hits).toEqual([
			{
				id: "tmdb:1019",
				tmdbId: 1019,
				name: "Mads Mikkelsen",
				photo: "https://image.tmdb.org/t/p/w276_and_h350_face/mads.jpg",
				knownFor: "Acting",
			},
		]);
	});

	it("bypasses Cinemeta via ?from= origin title when Cinemeta sits ahead of AIOMetadata", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("http://192.168.1.51")) {
				return new Response(
					JSON.stringify({
						meta: {
							id: "tt1211837",
							type: "movie",
							name: "Doctor Strange",
							cast: ["Mads Mikkelsen"],
						},
					}),
					{ status: 200 },
				);
			}
			if (url.startsWith("http://192.168.1.50/meta/movie/tt1211837.json")) {
				return new Response(
					JSON.stringify({
						meta: {
							id: "tt1211837",
							type: "movie",
							name: "Doctor Strange",
							app_extras: {
								cast: [{ name: "Mads Mikkelsen", tmdbId: 1019 }],
							},
						},
					}),
					{ status: 200 },
				);
			}
			if (url.startsWith("http://192.168.1.50/meta/person/tmdb%3A1019.json")) {
				return new Response(
					JSON.stringify({
						meta: {
							id: "tmdb:1019",
							type: "person",
							name: "Mads Mikkelsen",
							description: "Danish actor.",
							credits: [
								{
									id: "tt10288566",
									type: "movie",
									name: "Another Round",
									year: "2020",
								},
							],
						},
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const registry = new AddonRegistry([
			{
				url: "http://192.168.1.51/manifest.json",
				name: "Cinemeta",
				enabled: true,
				sortOrder: 0,
				baseUrl: "http://192.168.1.51",
				manifest: {
					id: "com.linvo.cinemeta",
					version: "1.0.0",
					name: "Cinemeta",
					types: ["movie", "series"],
					resources: ["catalog", "meta"],
					idPrefixes: ["tt"],
					catalogs: [],
				},
			},
			{
				url: "http://192.168.1.50/manifest.json",
				name: "AIOMetadata",
				enabled: true,
				sortOrder: 1,
				baseUrl: "http://192.168.1.50",
				manifest: {
					id: "aio-metadata",
					version: "4.3.2",
					name: "AIOMetadata",
					types: ["movie", "person"],
					resources: ["catalog", "meta"],
					idPrefixes: ["tmdb:", "tt"],
					catalogs: [],
				},
			},
		]);
		const client = new AddonClient(registry, fetchImpl);

		const detail = await pullPersonDetail({
			id: "name:Mads Mikkelsen",
			from: { type: "movie", id: "tt1211837" },
			deps: {
				client,
				registry,
				fetchImpl,
				tmdbApiKey: "",
				cache: new MemoryCache(),
			},
		});

		expect(detail).toMatchObject({
			id: "tmdb:1019",
			tmdbId: 1019,
			name: "Mads Mikkelsen",
			biography: "Danish actor.",
		});
		expect(detail?.movieCredits.map((m) => m.name)).toEqual(["Another Round"]);
		expect(
			fetchSpy.mock.calls.some(([u]) =>
				String(u).startsWith("http://192.168.1.51"),
			),
		).toBe(false);
	});

	it("supports tvdb: person routes and falls back to Wikipedia on search when Wikidata & addons miss", async () => {
		const fetchSpy = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("/meta/person/tvdb%3A8123.json")) {
				return new Response(
					JSON.stringify({
						meta: {
							id: "tvdb:8123",
							type: "person",
							name: "TVDB Actor",
							description: "TVDB Bio",
							ids: { tvdb: "8123" },
							credits: [
								{
									id: "tvdb:10",
									type: "series",
									name: "TVDB Series",
									year: "2023",
								},
							],
						},
					}),
					{ status: 200 },
				);
			}
			if (url.includes("wikidata.org")) {
				return new Response(null, { status: 503 });
			}
			if (url.includes("en.wikipedia.org/api/rest_v1/page/summary/")) {
				return new Response(
					JSON.stringify({
						type: "standard",
						description: "Danish actor",
						extract: "Mads Mikkelsen is a Danish actor.",
						thumbnail: { source: "https://wiki.example/mads.jpg" },
					}),
					{ status: 200 },
				);
			}
			return new Response(null, { status: 404 });
		});
		const fetchImpl = fetchSpy as unknown as typeof fetch;

		const registry = new AddonRegistry([
			{
				url: "http://192.168.1.52/manifest.json",
				name: "AIOMetadata TVDB",
				enabled: true,
				sortOrder: 0,
				baseUrl: "http://192.168.1.52",
				manifest: {
					id: "aio-tvdb",
					version: "4.3.2",
					name: "AIOMetadata TVDB",
					types: ["person"],
					resources: ["meta"],
					idPrefixes: ["tvdb:"],
					catalogs: [],
				},
			},
		]);
		expect(registry.hasPersonMetaProvider()).toBe(true);
		const client = new AddonClient(registry, fetchImpl);

		const tvdbDetail = await pullPersonDetail({
			id: "tvdb:8123",
			deps: { client, registry, fetchImpl, tmdbApiKey: "" },
		});
		expect(tvdbDetail).toMatchObject({
			id: "tvdb:8123",
			tvdbId: 8123,
			name: "TVDB Actor",
			biography: "TVDB Bio",
		});
		expect(tvdbDetail?.tvCredits.map((s) => s.name)).toEqual(["TVDB Series"]);

		const wikiHits = await searchPeople("Mads Mikkelsen", {
			fetchImpl,
			tmdbApiKey: "",
			cache: new MemoryCache(),
		});
		expect(wikiHits).toEqual([
			{
				id: "name:Mads Mikkelsen",
				tmdbId: null,
				name: "Mads Mikkelsen",
				photo: "https://wiki.example/mads.jpg",
				knownFor: "Danish actor",
			},
		]);
	});

	it("handles direct person hits, origin fallback without person meta, probe filtering, and TVDB+TMDB merge", async () => {
		const { resolvePersonViaAddons } = await import("./person-addon.ts");

		// 1. Direct person hits (`tmdb:` and `tvdb:`) and ignored non-person hit in people_search
		const directClient = {
			getMeta: vi.fn(async () => null),
			getCatalog: vi.fn(async () => ({
				metas: [
					{ id: "tt1", type: "movie", name: "Ignore Movie" },
					{ id: "bad", type: "person", name: "Bad ID" },
					{
						id: "tvdb:99",
						type: "person",
						name: "Direct TVDB",
						poster: "https://93.184.216.34/tvdb.jpg",
					},
				],
			})),
		};
		const catalogRef = {
			addonId: "aio",
			addon: {
				url: "http://192.168.1.50/manifest.json",
				name: "AIO",
				enabled: true,
				sortOrder: 0,
				baseUrl: "http://192.168.1.50",
				manifest: {
					id: "aio",
					name: "AIO",
					version: "1.0.0",
					types: ["movie"],
					resources: ["catalog"],
					catalogs: [],
				},
			},
			catalog: {
				id: "people_search",
				type: "movie",
				extraSupported: ["search"],
			},
		};
		const fakeRegistry = {
			idOf: (a: { manifest: { id: string } }) => a.manifest.id,
			personMetaAddons: () => [],
			personSearchCatalogs: () => [catalogRef],
			providersFor: () => [
				{ manifest: { id: "cinemeta" } },
				{ manifest: { id: "fallback" } },
			],
		};

		expect(
			await resolvePersonViaAddons("Direct TVDB", {
				client: directClient as never,
				registry: fakeRegistry as never,
			}),
		).toEqual({
			id: "tvdb:99",
			tmdbId: null,
			tvdbId: 99,
			name: "Direct TVDB",
			photo: "https://93.184.216.34/tvdb.jpg",
			knownFor: null,
		});

		// 2. Origin fallback without personMetaAddons falls through to slice(1) provider, then probe filtering
		const probeClient = {
			getMeta: vi.fn(async (_type: string, id: string) => {
				if (id === "tt1211837" || id === "tt1") {
					throw new Error("meta failed");
				}
				return {
					meta: {
						id,
						type: "movie",
						name: "Probe Movie",
						app_extras: { cast: [{ name: "Someone Else", tmdbId: 7 }] },
					},
				};
			}),
			getCatalog: vi.fn(async () => ({
				metas: [
					{ id: "other:1", type: "other", name: "Other" },
					{ id: "tt1", type: "movie", name: "Movie 1" },
					{ id: "tt1", type: "movie", name: "Movie 1 Dup" },
					{ id: "tt2", type: "series", name: "Series 2" },
					{ id: "tt3", type: "movie", name: "Movie 3 Skipped" },
				],
			})),
		};
		expect(
			await resolvePersonViaAddons("Missing Person", {
				client: probeClient as never,
				registry: fakeRegistry as never,
				from: { type: "movie", id: "tt1211837" },
			}),
		).toBeNull();
		// getCatalog only called once, getMeta called for origin fallback + 2 deduplicated probes
		expect(probeClient.getMeta).toHaveBeenCalledTimes(3);

		// 3. Rejecting getCatalog, no getCatalog, and no personSearchCatalogs return null cleanly
		expect(
			await resolvePersonViaAddons("Catalog Error", {
				client: {
					getMeta: vi.fn(async () => null),
					getCatalog: vi.fn(async () => {
						throw new Error("catalog error");
					}),
				} as never,
				registry: fakeRegistry as never,
			}),
		).toBeNull();
		expect(
			await resolvePersonViaAddons("Anyone", {
				client: { getMeta: vi.fn(async () => null) } as never,
				registry: fakeRegistry as never,
			}),
		).toBeNull();
		expect(
			await resolvePersonViaAddons("Anyone", {
				client: probeClient as never,
				registry: { ...fakeRegistry, personSearchCatalogs: () => [] } as never,
			}),
		).toBeNull();

		// 4. TVDB person detail merges with TMDB when addonDetail includes tmdbId and tmdbApiKey is set
		const tvdbWithTmdb = await pullPersonDetail({
			id: "tvdb:8123",
			deps: {
				tmdbApiKey: "v3key",
				cache: new MemoryCache(),
				client: {
					getMeta: vi.fn(async () => ({
						addon: { manifest: { id: "aio", name: "AIO" } },
						meta: {
							id: "tvdb:8123",
							type: "person",
							name: "Merged Actor",
							ids: { tvdb: "8123", tmdb: "6384" },
							credits: [],
						},
					})) as never,
				},
				fetchImpl: vi.fn(async (input: string | URL | Request) => {
					const url = String(input);
					if (url.includes("/person/6384/combined_credits")) {
						return new Response(JSON.stringify({ cast: [], crew: [] }), {
							status: 200,
						});
					}
					if (url.includes("/person/6384")) {
						return new Response(
							JSON.stringify({
								id: 6384,
								name: "Merged Actor",
								biography: "TMDB bio merged with TVDB.",
							}),
							{ status: 200 },
						);
					}
					return new Response(null, { status: 404 });
				}) as unknown as typeof fetch,
			},
		});
		expect(tvdbWithTmdb?.biography).toBe("TMDB bio merged with TVDB.");

		// 5. Defensive error guards on addon search + TMDB enrichment in pullPersonDetail & blank wiki name
		const emptyNameSearch = await searchPeople("Blank Hit", {
			cache: new MemoryCache(),
			client: {
				getMeta: vi.fn(async () => null),
				getCatalog: vi.fn(async () => ({
					metas: [{ id: "tmdb:555", type: "person", name: "   " }],
				})),
			} as never,
			registry: fakeRegistry as never,
			fetchImpl: vi.fn(
				async () => new Response(null, { status: 404 }),
			) as unknown as typeof fetch,
		});
		expect(emptyNameSearch[0]?.id).toBe("tmdb:555");

		const brokenAddonSearch = await searchPeople("Fallback Query", {
			cache: new MemoryCache(),
			from: { type: "movie", id: "tt123" },
			client: { getMeta: vi.fn(async () => null) } as never,
			registry: {
				...fakeRegistry,
				personMetaAddons: () => {
					throw new Error("broken registry");
				},
			} as never,
			fetchImpl: vi.fn(
				async () => new Response(null, { status: 404 }),
			) as unknown as typeof fetch,
		});
		expect(brokenAddonSearch).toEqual([]);

		const throwingTmdbCache = {
			get: vi.fn(async (key: string) => {
				if (key.startsWith("person:tmdb:")) {
					throw new Error("cache down");
				}
			}),
			set: vi.fn(async () => undefined),
		};
		const tmdbCatchDetail = await pullPersonDetail({
			id: "tmdb:6384",
			deps: {
				tmdbApiKey: "v3key",
				cache: throwingTmdbCache as never,
				client: { getMeta: vi.fn(async () => null) } as never,
				fetchImpl: vi.fn(
					async () => new Response(null, { status: 404 }),
				) as unknown as typeof fetch,
			},
		});
		expect(tmdbCatchDetail).toBeNull();

		const tvdbTmdbCatchDetail = await pullPersonDetail({
			id: "tvdb:8123",
			deps: {
				tmdbApiKey: "v3key",
				cache: throwingTmdbCache as never,
				client: {
					getMeta: vi.fn(async () => ({
						addon: { manifest: { id: "aio", name: "AIO" } },
						meta: {
							id: "tvdb:8123",
							type: "person",
							name: "Catch Actor",
							ids: { tvdb: "8123", tmdb: "6384" },
							credits: [],
						},
					})) as never,
				},
				fetchImpl: vi.fn(
					async () => new Response(null, { status: 404 }),
				) as unknown as typeof fetch,
			},
		});
		expect(tvdbTmdbCatchDetail?.id).toBe("tmdb:6384");
	});
});
