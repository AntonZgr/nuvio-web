import { describe, expect, it } from "vitest";
import type { Meta } from "#lib/addons/index.js";
import {
	castMembersFromMeta,
	mapAddonPersonMeta,
	mapTmdbPersonDetail,
	mapTmdbPersonSearch,
	matchPersonInMetaExtras,
	mergePersonDetails,
	parsePersonRouteId,
	parseWikidataPersonEntities,
	parseWikidataSearchIds,
	personAge,
	personRoutePath,
	releaseYearSortKey,
	shouldPreferCrewCredits,
} from "./person.ts";

describe("parsePersonRouteId & personRoutePath", () => {
	it("parses tmdb prefixed, tvdb prefixed, bare numeric, and name-based ids", () => {
		expect(parsePersonRouteId("tmdb:27163")).toEqual({
			tmdbId: 27_163,
			tvdbId: null,
			name: null,
		});
		expect(parsePersonRouteId("27163")).toEqual({
			tmdbId: 27_163,
			tvdbId: null,
			name: null,
		});
		expect(parsePersonRouteId("tvdb:8123")).toEqual({
			tmdbId: null,
			tvdbId: 8123,
			name: null,
		});
		expect(parsePersonRouteId("name:Keanu Reeves")).toEqual({
			tmdbId: null,
			tvdbId: null,
			name: "Keanu Reeves",
		});
		expect(parsePersonRouteId("Keanu Reeves")).toEqual({
			tmdbId: null,
			tvdbId: null,
			name: "Keanu Reeves",
		});
		expect(parsePersonRouteId("0")).toEqual({
			tmdbId: null,
			tvdbId: null,
			name: "0",
		});
		expect(parsePersonRouteId("name:   ")).toEqual({
			tmdbId: null,
			tvdbId: null,
			name: null,
		});
	});

	it("builds encoded person route paths", () => {
		expect(
			personRoutePath({
				tmdbId: 6384,
				name: "Keanu Reeves",
				from: { type: "movie", id: "tt0133093" },
			}),
		).toBe("person/tmdb%3A6384?name=Keanu+Reeves");
		expect(personRoutePath({ tvdbId: 8123, name: "Someone" })).toBe(
			"person/tvdb%3A8123?name=Someone",
		);
		expect(
			personRoutePath({
				tmdbId: 592_210,
				name: "Gianluigi Calderone",
				preferCrew: true,
			}),
		).toBe("person/tmdb%3A592210?name=Gianluigi+Calderone&preferCrew=1");
		expect(personRoutePath({ name: "Keanu Reeves" })).toBe(
			"person/name%3AKeanu%20Reeves",
		);
		expect(
			personRoutePath({
				name: "Mads Mikkelsen",
				from: { type: "movie", id: "tt1211837" },
			}),
		).toBe("person/name%3AMads%20Mikkelsen?from=movie%3Att1211837");
	});
});

describe("castMembersFromMeta", () => {
	it("merges app_extras.cast with flat cast names without duplicates", () => {
		const members = castMembersFromMeta({
			cast: ["Keanu Reeves", "Gabriele Ferzetti", "Extra Actor"],
			app_extras: {
				cast: [
					{
						name: "Keanu Reeves",
						character: "Jack Traven",
						photo: "https://image.tmdb.org/t/p/w276_and_h350_face/abc.jpg",
						tmdbId: 6384,
					},
					{
						name: "Gabriele Ferzetti",
						character: "Dr. Emilio Rutelli",
						photo: null,
						tmdbId: 4961,
					},
				],
			},
		});

		expect(members).toEqual([
			{
				name: "Keanu Reeves",
				character: "Jack Traven",
				photo: "https://image.tmdb.org/t/p/w276_and_h350_face/abc.jpg",
				tmdbId: 6384,
			},
			{
				name: "Gabriele Ferzetti",
				character: "Dr. Emilio Rutelli",
				photo: null,
				tmdbId: 4961,
			},
			{ name: "Extra Actor" },
		]);
		expect(castMembersFromMeta(null)).toEqual([]);
	});
});

describe("personAge & releaseYearSortKey & shouldPreferCrewCredits", () => {
	it("computes current age and age at death", () => {
		const now = new Date("2026-12-05T00:00:00Z");
		expect(personAge("1955-03-09", null, now)).toBe(71);
		expect(personAge("1955-12-20", null, now)).toBe(70);
		expect(personAge("1925-03-17", "2015-12-02", now)).toBe(90);
		expect(personAge(null, null, now)).toBeNull();
	});

	it("extracts leading 4-digit year for sorting", () => {
		expect(releaseYearSortKey("2012-04-20")).toBe(2012);
		expect(releaseYearSortKey("1974")).toBe(1974);
		expect(releaseYearSortKey(undefined)).toBe(0);
	});

	it("prefers crew credits for non-acting departments", () => {
		expect(shouldPreferCrewCredits("Acting")).toBe(false);
		expect(shouldPreferCrewCredits("Directing")).toBe(true);
		expect(shouldPreferCrewCredits("Writing")).toBe(true);
		expect(shouldPreferCrewCredits(null)).toBe(false);
	});
});

describe("mapAddonPersonMeta", () => {
	it("maps AIOMetadata person meta into movie and series credits sorted newest first", () => {
		const meta: Meta = {
			id: "tmdb:27163",
			type: "person",
			name: "Keanu Reeves",
			description: "Canadian actor.",
			poster: "https://image.tmdb.org/t/p/h632/reeves.jpg",
			birthday: "1955-03-09",
			birthPlace: "Roma, Italy",
			ids: { tmdb: "27163", imdb: "nm0001560" },
			credits: [
				{
					id: "tt0080745",
					type: "movie",
					name: "Flash Gordon",
					poster: "https://example.com/flash.jpg",
					releaseInfo: "1980",
				},
				{
					id: "tt1859650",
					type: "movie",
					name: "To Rome with Love",
					poster: "https://example.com/rome.jpg",
					releaseInfo: "2012",
				},
				{
					id: "tt0167565",
					type: "series",
					name: "The Count of Monte Cristo",
					poster: "https://example.com/monte.jpg",
					releaseInfo: "1998",
				},
			],
		};

		const detail = mapAddonPersonMeta(meta);
		expect(detail.tmdbId).toBe(27_163);
		expect(detail.imdbId).toBe("nm0001560");
		expect(detail.movieCredits.map((m) => m.id)).toEqual([
			"tt1859650",
			"tt0080745",
		]);
		expect(detail.tvCredits.map((s) => s.id)).toEqual(["tt0167565"]);
	});
});

describe("mapTmdbPersonDetail & mergePersonDetails", () => {
	it("merges cast and crew credits, preserves addon IDs/posters, and filters self appearances", () => {
		const person = {
			id: 84_833,
			name: "Zach Cregger",
			biography: "American comedian, actor, writer, director and producer.",
			birthday: "1981-03-01",
			deathday: null,
			place_of_birth: "Arlington, Virginia, USA",
			profile_path: "/cregger.jpg",
			known_for_department: "Acting",
			imdb_id: "nm1199107",
		};
		const credits = {
			cast: [
				{
					id: 913_290,
					media_type: "movie",
					title: "Barbarian",
					poster_path: "/barbarian.jpg",
					release_date: "2022-08-29",
					character: "Everett",
					vote_count: 3796,
				},
				{
					id: 99_367,
					media_type: "movie",
					title: "Date and Switch",
					poster_path: "/date.jpg",
					release_date: "2014-02-14",
					character: "Greg",
					vote_count: 250,
				},
				{
					id: 22_980,
					media_type: "tv",
					name: "Watch What Happens Live",
					poster_path: "/talk.jpg",
					first_air_date: "2009-07-16",
					character: "Self - Guest",
					genre_ids: [10_767, 35],
				},
				{
					id: 10_420,
					media_type: "tv",
					name: "The Whitest Kids U' Know",
					poster_path: "/wkuk.jpg",
					first_air_date: "2007-03-20",
					character: "",
					genre_ids: [35],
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
					vote_count: 1500,
				},
				{
					id: 1_078_605,
					media_type: "movie",
					title: "Weapons",
					poster_path: "/weapons.jpg",
					release_date: "2025-08-04",
					department: "Writing",
					job: "Writer",
					vote_count: 1500,
				},
				{
					id: 913_290,
					media_type: "movie",
					title: "Barbarian",
					poster_path: "/barbarian.jpg",
					release_date: "2022-08-29",
					department: "Directing",
					job: "Director",
					vote_count: 3796,
				},
				{
					id: 10_420,
					media_type: "tv",
					name: "The Whitest Kids U' Know",
					poster_path: "/wkuk.jpg",
					first_air_date: "2007-03-20",
					department: "Creator",
					job: "Creator",
				},
			],
		};

		const detail = mapTmdbPersonDetail(person, credits);
		expect(detail.movieCredits.map((m) => m.name)).toEqual([
			"Weapons",
			"Barbarian",
			"Date and Switch",
		]);
		expect(detail.movieCredits[0]).toMatchObject({
			id: "tmdb:1078605",
			creditKind: "crew",
			roleLabel: "Director, Writer",
		});
		expect(detail.movieCredits[1]).toMatchObject({
			id: "tmdb:913290",
			creditKind: "both",
			roleLabel: "Director · Everett",
		});
		expect(detail.movieCredits[2]).toMatchObject({
			id: "tmdb:99367",
			creditKind: "cast",
			roleLabel: "Greg",
		});
		// Unscripted talk show ("Self - Guest") filtered out; scripted series kept with Creator role
		expect(detail.tvCredits.map((s) => s.id)).toEqual(["tmdb:10420"]);
		expect(detail.tvCredits[0]).toMatchObject({
			creditKind: "both",
			roleLabel: "Creator",
		});
		expect(detail.profilePhoto).toBe(
			"https://image.tmdb.org/t/p/w500/cregger.jpg",
		);

		const merged = mergePersonDetails(
			{
				...detail,
				deathday: null,
				knownFor: null,
				movieCredits: [
					{
						id: "tt26581740",
						type: "movie",
						name: "Weapons",
						poster: "https://postersplus.example/weapons.jpg",
						releaseInfo: "2025",
					},
					{
						id: "tt15791034",
						type: "movie",
						name: "Barbarian",
						poster: "https://postersplus.example/barbarian.jpg",
						releaseInfo: "2022",
					},
				],
				tvCredits: [],
			},
			detail,
			{ preferCrew: true },
		);
		expect(merged?.movieCredits.map((m) => m.id)).toEqual([
			"tt26581740",
			"tt15791034",
			"tmdb:99367",
		]);
		expect(merged?.movieCredits[0]).toMatchObject({
			poster: "https://postersplus.example/weapons.jpg",
			creditKind: "crew",
			roleLabel: "Director, Writer",
		});
		expect(merged?.tvCredits[0]?.id).toBe("tmdb:10420");
		expect(merged?.knownFor).toBe("Acting");
	});
});

describe("TMDB & Wikidata search parsers", () => {
	it("maps TMDB search results and skips duplicates or invalid entries", () => {
		expect(mapTmdbPersonSearch(null)).toEqual([]);
		const hits = mapTmdbPersonSearch({
			results: [
				{
					id: 6384,
					name: "Keanu Reeves",
					profile_path: "/reeves.jpg",
					known_for_department: "Acting",
					known_for: [{ title: "The Matrix" }],
				},
				{
					id: 6384,
					name: "Keanu Reeves",
				},
				{
					id: 0,
					name: "Invalid",
				},
				{
					id: 99,
					name: "",
					known_for_department: null,
					known_for: [{ name: "Show Only" }],
				},
				{
					id: 100,
					name: "Dept Only",
					known_for_department: "Directing",
					known_for: [],
				},
				{
					id: 101,
					name: "Titles Only",
					known_for_department: null,
					known_for: [{ name: "TV Credit" }],
				},
			],
		});
		expect(hits).toEqual([
			{
				id: "tmdb:6384",
				tmdbId: 6384,
				name: "Keanu Reeves",
				photo: "https://image.tmdb.org/t/p/w500/reeves.jpg",
				knownFor: "Acting · The Matrix",
			},
			{
				id: "tmdb:100",
				tmdbId: 100,
				name: "Dept Only",
				photo: null,
				knownFor: "Directing",
			},
			{
				id: "tmdb:101",
				tmdbId: 101,
				name: "Titles Only",
				photo: null,
				knownFor: "TV Credit",
			},
		]);
		expect(personAge(null, null)).toBeNull();
		expect(personAge("bad-date", null)).toBeNull();
		expect(
			personAge("1800-01-01", null, new Date("2026-01-01T00:00:00Z")),
		).toBeNull();
		expect(shouldPreferCrewCredits(null)).toBe(false);
		expect(shouldPreferCrewCredits("Directing")).toBe(true);
		expect(shouldPreferCrewCredits("Acting")).toBe(false);

		const many = mapTmdbPersonSearch({
			results: Array.from({ length: 12 }, (_, idx) => ({
				id: idx + 1,
				name: `Actor ${idx + 1}`,
			})),
		});
		expect(many).toHaveLength(8);

		expect(
			mergePersonDetails(
				{
					id: "name:Unknown",
					tmdbId: null,
					imdbId: null,
					name: "Unknown",
					biography: null,
					birthday: null,
					deathday: null,
					placeOfBirth: null,
					profilePhoto: null,
					knownFor: null,
					movieCredits: [],
					tvCredits: [],
				},
				{
					id: "",
					tmdbId: 42,
					imdbId: "nm0042",
					name: "Known",
					biography: "Bio",
					birthday: "1980-01-01",
					deathday: "2020-01-01",
					placeOfBirth: "City",
					profilePhoto: "https://img/p.jpg",
					knownFor: null,
					movieCredits: [],
					tvCredits: [],
				},
			),
		).toMatchObject({
			id: "name:Unknown",
			tmdbId: 42,
			imdbId: "nm0042",
			name: "Known",
			biography: "Bio",
			deathday: "2020-01-01",
			knownFor: null,
		});
		expect(
			mergePersonDetails(
				{
					id: "tmdb:7",
					tmdbId: 7,
					imdbId: null,
					name: "Keep Name",
					biography: null,
					birthday: null,
					deathday: null,
					placeOfBirth: null,
					profilePhoto: null,
					knownFor: "Acting",
					movieCredits: [],
					tvCredits: [],
				},
				{
					id: "tmdb:7",
					tmdbId: 7,
					imdbId: null,
					name: "Unknown",
					biography: null,
					birthday: null,
					deathday: null,
					placeOfBirth: null,
					profilePhoto: null,
					knownFor: null,
					movieCredits: [],
					tvCredits: [],
				},
			),
		).toMatchObject({ name: "Keep Name", knownFor: "Acting" });
	});

	it("parses Wikidata search ids and P4985 TMDB person claims", () => {
		expect(parseWikidataSearchIds(null)).toEqual([]);
		expect(parseWikidataSearchIds({})).toEqual([]);
		const ids = parseWikidataSearchIds({
			search: [{ id: "Q43416" }, { id: "Q1079" }, { id: "bad" }, null as never],
		});
		expect(ids).toEqual(["Q43416", "Q1079"]);

		expect(parseWikidataPersonEntities(null, ids)).toEqual([]);
		expect(parseWikidataPersonEntities({}, ids)).toEqual([]);

		const hits = parseWikidataPersonEntities(
			{
				entities: {
					Q43416: {
						labels: { en: { value: "Keanu Reeves" } },
						descriptions: { en: { value: "Canadian actor (born 1964)" } },
						claims: {
							P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
						},
					},
					Q294647: {
						labels: { mul: { value: "Mads Mikkelsen" } },
						descriptions: { en: { value: "Danish actor (born 1965)" } },
						claims: {
							P4985: [{ mainsnak: { datavalue: { value: "1019" } } }],
						},
					},
					Q999: {
						labels: { en: { value: "Duplicate" } },
						claims: {
							P4985: [{ mainsnak: { datavalue: { value: "6384" } } }],
						},
					},
					Q998: {
						claims: {
							P4985: [{ mainsnak: { datavalue: { value: "777" } } }],
						},
					},
					Q1079: {
						labels: { en: { value: "Breaking Bad" } },
						descriptions: { en: { value: "TV series" } },
						claims: {},
					},
				},
			},
			["Q43416", "Q294647", "Q1079", "Q999", "Q998", "Q_MISSING"],
		);
		expect(hits).toEqual([
			{
				id: "tmdb:6384",
				tmdbId: 6384,
				name: "Keanu Reeves",
				photo: null,
				knownFor: "Canadian actor (born 1964)",
			},
			{
				id: "tmdb:1019",
				tmdbId: 1019,
				name: "Mads Mikkelsen",
				photo: null,
				knownFor: "Danish actor (born 1965)",
			},
		]);
	});

	it("matches cast, directors, and writers in app_extras and maps tvdb person meta", () => {
		const meta: Meta = {
			id: "tt1375666",
			type: "movie",
			name: "Inception",
			app_extras: {
				cast: [
					{ name: "No ID" },
					{ name: "   ", tmdbId: 1 },
					{
						name: "Zoë Kravitz",
						tmdbId: 37_153,
						photo: "https://img/zoe.jpg",
					},
				],
				directors: [
					{
						name: "Christopher Nolan",
						tmdbId: 525,
						photo: "https://img/nolan.jpg",
					},
				],
			},
		};
		expect(matchPersonInMetaExtras(null, "Mads")).toBeNull();
		expect(matchPersonInMetaExtras(meta, "   ")).toBeNull();
		expect(matchPersonInMetaExtras(meta, "zoe kravitz")).toEqual({
			name: "Zoë Kravitz",
			tmdbId: 37_153,
			photo: "https://img/zoe.jpg",
			knownFor: "Acting",
		});
		expect(matchPersonInMetaExtras(meta, "Kravitz")).toEqual({
			name: "Zoë Kravitz",
			tmdbId: 37_153,
			photo: "https://img/zoe.jpg",
			knownFor: "Acting",
		});
		expect(matchPersonInMetaExtras(meta, "Christopher Nolan")).toEqual({
			name: "Christopher Nolan",
			tmdbId: 525,
			photo: "https://img/nolan.jpg",
			knownFor: "Directing",
		});
		expect(matchPersonInMetaExtras(meta, "Unknown Person")).toBeNull();

		const tvdbPerson = mapAddonPersonMeta({
			id: "tvdb:8123",
			type: "person",
			name: "TVDB Person",
			ids: { tvdb: "8123" },
			credits: [],
		});
		expect(tvdbPerson).toMatchObject({
			id: "tvdb:8123",
			tmdbId: null,
			tvdbId: 8123,
			name: "TVDB Person",
		});
	});
});
