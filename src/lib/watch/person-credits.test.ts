import { describe, expect, it } from "vitest";
import type { MetaPreview } from "#lib/addons/index.js";
import {
	dedupeAndSortCredits,
	mergeCreditLists,
	mergeTmdbCredits,
	normalizeAddonCredit,
	releaseYearSortKey,
	tmdbImageUrl,
} from "./person-credits.ts";

function makePreview(overrides: Partial<MetaPreview> = {}): MetaPreview {
	return {
		id: "tt0133093",
		type: "movie",
		name: "The Matrix",
		genres: [],
		...overrides,
	};
}

describe("tmdbImageUrl", () => {
	it("normalizes relative paths, full URLs, and invalid inputs", () => {
		expect(tmdbImageUrl(null)).toBeNull();
		expect(tmdbImageUrl("")).toBeNull();
		expect(tmdbImageUrl("   ")).toBeNull();
		expect(tmdbImageUrl("https://cdn.example.com/p.jpg")).toBe(
			"https://cdn.example.com/p.jpg",
		);
		expect(tmdbImageUrl("http://cdn.example.com/p.jpg")).toBe(
			"http://cdn.example.com/p.jpg",
		);
		expect(tmdbImageUrl("https://[invalid")).toBeNull();
		expect(tmdbImageUrl("/abc.jpg", "w780")).toBe(
			"https://image.tmdb.org/t/p/w780/abc.jpg",
		);
		expect(tmdbImageUrl("abc.jpg", "h632")).toBe(
			"https://image.tmdb.org/t/p/h632/abc.jpg",
		);
	});
});

describe("releaseYearSortKey & dedupeAndSortCredits", () => {
	it("parses four-digit years and falls back to zero", () => {
		expect(releaseYearSortKey("1999-03-31")).toBe(1999);
		expect(releaseYearSortKey(null)).toBe(0);
		expect(releaseYearSortKey("TBA")).toBe(0);
	});

	it("deduplicates by type:id and sorts by year, voteCount, popularity, then rating", () => {
		const out = dedupeAndSortCredits([
			makePreview({
				id: "1",
				releaseInfo: "2020",
				voteCount: 10,
				popularity: 5,
				imdbRating: "7.0",
			}),
			makePreview({
				id: "1",
				releaseInfo: "1990",
				name: "Duplicate ignored",
			}),
			makePreview({
				id: "2",
				releaseInfo: "2023",
				voteCount: 1,
			}),
			makePreview({
				id: "3",
				releaseInfo: "2020",
				voteCount: 50,
			}),
			makePreview({
				id: "4",
				releaseInfo: "2020",
				voteCount: 10,
				popularity: 12,
			}),
			makePreview({
				id: "5",
				releaseInfo: "2020",
				voteCount: 10,
				popularity: 5,
				imdbRating: "8.4",
			}),
			makePreview({
				id: "6",
				releaseInfo: "2020",
				voteCount: 10,
				popularity: 5,
				imdbRating: "bad",
			}),
		]);

		expect(out.map((item) => item.id)).toEqual(["2", "3", "4", "5", "1", "6"]);
	});
});

describe("normalizeAddonCredit", () => {
	it("filters non-playable types and normalizes release info, urls, and metadata", () => {
		expect(
			normalizeAddonCredit({
				id: "ch1",
				type: "channel" as MetaPreview["type"],
				name: "News",
			}),
		).toBeNull();

		expect(
			normalizeAddonCredit({
				id: "m1",
				type: "movie",
				name: "Speed",
				year: 1994,
				poster: "ftp://bad",
				background: "https://img.test/bg.jpg",
				logo: "   ",
				creditKind: "cast",
				roleLabel: "Jack Traven",
				voteCount: 100,
				popularity: 42,
			}),
		).toEqual({
			id: "m1",
			type: "movie",
			name: "Speed",
			poster: undefined,
			posterShape: undefined,
			background: "https://img.test/bg.jpg",
			logo: undefined,
			description: undefined,
			releaseInfo: "1994",
			imdbRating: undefined,
			genres: [],
			creditKind: "cast",
			roleLabel: "Jack Traven",
			voteCount: 100,
			popularity: 42,
		});

		const fromReleased = normalizeAddonCredit({
			id: "s1",
			type: "series",
			name: "Show",
			released: "2018-05-01T00:00:00Z",
		});
		expect(fromReleased?.releaseInfo).toBe("2018");
	});
});

describe("mergeTmdbCredits", () => {
	it("filters self appearances, unscripted TV, and invalid rows while merging cast and crew", () => {
		const movies = mergeTmdbCredits(
			[
				// Filtered out by media_type / missing poster / missing title
				{
					id: 1,
					media_type: "tv",
					title: "Wrong type",
					poster_path: "/x.jpg",
				},
				{ id: 2, media_type: "movie", title: "No poster", poster_path: null },
				{ id: 3, media_type: "movie", title: "   ", poster_path: "/x.jpg" },
				// Filtered out as documentary self appearance & AS_THEMSELVES
				{
					id: 4,
					media_type: "movie",
					title: "Doc Self",
					poster_path: "/d.jpg",
					genre_ids: [99],
					character: "",
				},
				{
					id: 5,
					media_type: "movie",
					title: "Award Show",
					poster_path: "/a.jpg",
					character: "Himself - Presenter",
				},
				// Kept: scripted character in documentary + fallback original_title
				{
					id: 6,
					media_type: "movie",
					original_title: "John Wick",
					poster_path: "/jw.jpg",
					release_date: "2014-10-24",
					character: "John Wick",
					genre_ids: [99],
					vote_count: 10,
					popularity: 20,
				},
				// Actor with no character string -> falls back to "Actor"
				{
					id: 7,
					media_type: "movie",
					title: "Point Break",
					poster_path: "/pb.jpg",
					character: "",
				},
			],
			[
				// Merged with cast #6, bumping voteCount/popularity and sorting jobs
				{
					id: 6,
					media_type: "movie",
					title: "John Wick",
					poster_path: "/jw.jpg",
					job: "Producer",
					vote_count: 500,
					popularity: 99,
				},
				{
					id: 6,
					media_type: "movie",
					title: "John Wick",
					poster_path: "/jw.jpg",
					job: "Director",
				},
				{
					id: 6,
					media_type: "movie",
					title: "John Wick",
					poster_path: "/jw.jpg",
					job: "Stunt Coordinator",
				},
				// Crew-only without job falls back to department; empty leaves roleLabel omitted
				{
					id: 8,
					media_type: "movie",
					name: "Unknown Role Film",
					poster_path: "/u.jpg",
					job: "",
					department: "",
				},
				{
					id: 9,
					media_type: "movie",
					original_name: "Camera Work",
					poster_path: "/c.jpg",
					department: "Directing",
				},
				// Ignored invalid crew entry
				{ id: 0, media_type: "movie", title: "Invalid", poster_path: "/i.jpg" },
			],
			"movie",
		);

		expect(movies.find((m) => m.id === "tmdb:6")).toMatchObject({
			name: "John Wick",
			releaseInfo: "2014",
			creditKind: "both",
			roleLabel: "Director, Producer, Stunt Coordinator · John Wick",
			voteCount: 500,
			popularity: 99,
		});
		expect(movies.find((m) => m.id === "tmdb:7")?.roleLabel).toBe("Actor");
		expect(movies.find((m) => m.id === "tmdb:8")).toMatchObject({
			creditKind: "crew",
		});
		expect(movies.find((m) => m.id === "tmdb:8")?.roleLabel).toBeUndefined();
		expect(movies.find((m) => m.id === "tmdb:9")?.roleLabel).toBe("Directing");

		const series = mergeTmdbCredits(
			[
				// Unscripted TV genre filtered out
				{
					id: 10,
					media_type: "tv",
					name: "Late Show",
					poster_path: "/ls.jpg",
					genre_ids: [10_767],
					character: "Guest",
				},
				// Scripted TV using original_name & first_air_date
				{
					id: 11,
					media_type: "tv",
					original_name: "Cyberpunk Series",
					poster_path: "/cp.jpg",
					first_air_date: "2020-12-10",
					character: "Johnny Silverhand",
				},
			],
			[],
			"tv",
		);

		expect(series).toHaveLength(1);
		expect(series[0]).toMatchObject({
			id: "tmdb:11",
			type: "series",
			name: "Cyberpunk Series",
			releaseInfo: "2020",
			creditKind: "cast",
			roleLabel: "Johnny Silverhand",
		});
	});
});

describe("mergeCreditLists", () => {
	it("handles empty inputs and matches by id, normalized title+year, and unique normalized title", () => {
		const sampleAddon = [
			makePreview({
				id: "tt1",
				name: "Speed",
				releaseInfo: "1994",
			}),
		];
		const sampleTmdb = [
			makePreview({
				id: "tmdb:6384",
				name: "The Matrix",
				releaseInfo: "1999",
			}),
		];
		expect(mergeCreditLists([], sampleTmdb)).toEqual(sampleTmdb);
		expect(mergeCreditLists(sampleAddon, [])).toEqual(sampleAddon);

		const merged = mergeCreditLists(
			[
				// Matches by exact id
				makePreview({ id: "tmdb:1", name: "Exact Match", poster: undefined }),
				// Matches by title + year (diacritic + punctuation tolerant)
				makePreview({
					id: "tt-year",
					name: "Café: 1999!",
					releaseInfo: "1999",
				}),
				// Matches unique title without year
				makePreview({ id: "tt-unique", name: "Unique Film" }),
				// Ambiguous title across two TMDB years -> does NOT match without year
				makePreview({ id: "tt-ambig", name: "Remake" }),
				// Non-alphanumeric title -> skipped in match lookup
				makePreview({ id: "tt-punct", name: "!!!" }),
			],
			[
				makePreview({
					id: "tmdb:1",
					name: "Exact Match",
					poster: "https://img.test/exact.jpg",
					description: "Exact desc",
					releaseInfo: "2001",
					imdbRating: "7.5",
					creditKind: "cast",
					roleLabel: "Lead",
					voteCount: 40,
					popularity: 8,
				}),
				makePreview({
					id: "tmdb:2",
					name: "Cafe 1999",
					releaseInfo: "1999",
					poster: "https://img.test/cafe.jpg",
				}),
				makePreview({
					id: "tmdb:3",
					name: "Unique Film",
					releaseInfo: "2010",
					background: "https://img.test/bg.jpg",
				}),
				makePreview({ id: "tmdb:4", name: "Remake", releaseInfo: "1985" }),
				makePreview({ id: "tmdb:5", name: "Remake", releaseInfo: "2012" }),
				makePreview({ id: "tmdb:6", name: "---", releaseInfo: "2022" }),
			],
		);

		expect(merged.find((c) => c.id === "tmdb:1")).toMatchObject({
			poster: "https://img.test/exact.jpg",
			description: "Exact desc",
			roleLabel: "Lead",
		});
		expect(merged.find((c) => c.id === "tt-year")?.poster).toBe(
			"https://img.test/cafe.jpg",
		);
		expect(merged.find((c) => c.id === "tt-unique")?.background).toBe(
			"https://img.test/bg.jpg",
		);
		expect(
			merged.find((c) => c.id === "tt-ambig")?.releaseInfo,
		).toBeUndefined();
		// Unmatched TMDB rows remain appended
		expect(merged.some((c) => c.id === "tmdb:4")).toBe(true);
		expect(merged.some((c) => c.id === "tmdb:5")).toBe(true);
		expect(merged.some((c) => c.id === "tmdb:6")).toBe(true);
	});
});
