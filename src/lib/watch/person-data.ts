import type { AddonClient, AddonRegistry } from "#lib/addons/index.js";
import { readJsonCapped, safeFetch } from "#lib/server/safe-fetch.js";
import type { Cache } from "#lib/services/cache.service.js";
import { readThrough } from "#lib/services/read-through.js";
import {
	mapAddonPersonMeta,
	mapTmdbPersonDetail,
	mapTmdbPersonSearch,
	mergePersonDetails,
	type PersonDetail,
	type PersonSummary,
	parsePersonRouteId,
	parseWikidataPersonEntities,
	parseWikidataSearchIds,
	type TmdbPersonCreditsResponse,
	type TmdbPersonResponse,
	type TmdbPersonSearchResponse,
} from "./person.ts";
import { resolvePersonViaAddons } from "./person-addon.ts";

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIPEDIA_SUMMARY_API =
	"https://en.wikipedia.org/api/rest_v1/page/summary";
const WIKIMEDIA_USER_AGENT =
	"NuvioWeb/1.0 (https://github.com/zedensix/nuvio-web)";

const REQUEST_TIMEOUT_MS = 6000;
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const PERSON_TTL_MS = 60 * 60_000;
const SEARCH_TTL_MS = 60 * 60_000;
const WIKIDATA_TTL_MS = 24 * 60 * 60_000;

const PERSON_HINT =
	/\b(actor|actress|filmmaker|director|producer|screenwriter|comedian|performer|singer|musician|model|voice)\b/i;

export interface PersonDataDeps {
	client?:
		| (Pick<AddonClient, "getMeta"> & Partial<Pick<AddonClient, "getCatalog">>)
		| null;
	registry?: Pick<
		AddonRegistry,
		"idOf" | "personMetaAddons" | "personSearchCatalogs" | "providersFor"
	> | null;
	cache?: Cache;
	fetchImpl?: typeof fetch;
	tmdbApiKey?: string | null;
	language?: string;
	from?: { type: string; id: string } | null;
}

async function fetchJson<T>(
	url: string,
	fetchImpl: typeof fetch,
	headers: Record<string, string> = { accept: "application/json" },
): Promise<T | null> {
	try {
		const response = await safeFetch(url, fetchImpl, {
			headers,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) {
			return null;
		}
		return (await readJsonCapped(response, MAX_JSON_BYTES)) as T;
	} catch {
		return null;
	}
}

function tmdbHeaders(apiKey: string): {
	queryKey: string;
	headers: Record<string, string>;
} {
	const trimmed = apiKey.trim();
	// TMDB supports both v3 API keys (32-char hex) and v4 Bearer read-access tokens (JWT).
	if (trimmed.includes(".")) {
		return {
			queryKey: "",
			headers: {
				accept: "application/json",
				authorization: `Bearer ${trimmed}`,
			},
		};
	}
	return {
		queryKey: trimmed,
		headers: { accept: "application/json" },
	};
}

function tmdbUrl(
	path: string,
	params: Record<string, string>,
	apiKey: string,
): { url: string; headers: Record<string, string> } {
	const auth = tmdbHeaders(apiKey);
	const url = new URL(`${TMDB_API_BASE}${path}`);
	if (auth.queryKey) {
		url.searchParams.set("api_key", auth.queryKey);
	}
	for (const [key, value] of Object.entries(params)) {
		if (value) {
			url.searchParams.set(key, value);
		}
	}
	return { url: url.toString(), headers: auth.headers };
}

async function cachedReadThrough<T>(
	cache: Cache | undefined,
	key: string,
	ttlMs: number,
	produce: () => Promise<{ value: T; keep: boolean }>,
): Promise<T> {
	if (!cache) {
		return (await produce()).value;
	}
	return await readThrough(cache, key, ttlMs, produce);
}

async function fetchTmdbPerson({
	tmdbId,
	apiKey,
	language,
	preferCrew,
	cache,
	fetchImpl,
}: {
	tmdbId: number;
	apiKey: string;
	language: string;
	preferCrew: boolean;
	cache?: Cache;
	fetchImpl: typeof fetch;
}): Promise<PersonDetail | null> {
	const key = `person:tmdb:${tmdbId}:${language}:${preferCrew ? "crew" : "auto"}`;
	return await cachedReadThrough(cache, key, PERSON_TTL_MS, async () => {
		const personReq = tmdbUrl(`/person/${tmdbId}`, { language }, apiKey);
		const creditsReq = tmdbUrl(
			`/person/${tmdbId}/combined_credits`,
			{ language },
			apiKey,
		);
		const [person, credits] = await Promise.all([
			fetchJson<TmdbPersonResponse>(
				personReq.url,
				fetchImpl,
				personReq.headers,
			),
			fetchJson<TmdbPersonCreditsResponse>(
				creditsReq.url,
				fetchImpl,
				creditsReq.headers,
			),
		]);
		if (!person?.id) {
			return { value: null, keep: false };
		}
		if (
			!(person.biography?.trim() || language.toLowerCase().startsWith("en"))
		) {
			const enReq = tmdbUrl(`/person/${tmdbId}`, { language: "en" }, apiKey);
			const enPerson = await fetchJson<TmdbPersonResponse>(
				enReq.url,
				fetchImpl,
				enReq.headers,
			);
			if (enPerson?.biography?.trim()) {
				person.biography = enPerson.biography;
			}
		}
		return {
			value: mapTmdbPersonDetail(person, credits, { preferCrew }),
			keep: true,
		};
	});
}

async function searchWikidataPeople(
	query: string,
	{ cache, fetchImpl }: { cache?: Cache; fetchImpl: typeof fetch },
): Promise<PersonSummary[]> {
	const normalized = query.trim().toLowerCase();
	if (!normalized) {
		return [];
	}
	return await cachedReadThrough(
		cache,
		`person:wikidata:search:${normalized}`,
		WIKIDATA_TTL_MS,
		async () => {
			const headers = {
				accept: "application/json",
				"user-agent": WIKIMEDIA_USER_AGENT,
			};
			const searchUrl = new URL(WIKIDATA_API);
			searchUrl.searchParams.set("action", "wbsearchentities");
			searchUrl.searchParams.set("search", query.trim());
			searchUrl.searchParams.set("language", "en");
			searchUrl.searchParams.set("format", "json");
			searchUrl.searchParams.set("limit", "5");

			const searchData = await fetchJson<unknown>(
				searchUrl.toString(),
				fetchImpl,
				headers,
			);
			const ids = parseWikidataSearchIds(searchData);
			if (ids.length === 0) {
				return { value: [], keep: searchData !== null };
			}

			const entitiesUrl = new URL(WIKIDATA_API);
			entitiesUrl.searchParams.set("action", "wbgetentities");
			entitiesUrl.searchParams.set("ids", ids.join("|"));
			entitiesUrl.searchParams.set("props", "claims|labels|descriptions");
			entitiesUrl.searchParams.set("languages", "en|mul");
			entitiesUrl.searchParams.set("format", "json");

			const entitiesData = await fetchJson<unknown>(
				entitiesUrl.toString(),
				fetchImpl,
				headers,
			);
			if (!entitiesData) {
				return { value: [], keep: false };
			}
			return {
				value: parseWikidataPersonEntities(entitiesData, ids),
				keep: true,
			};
		},
	);
}

interface WikipediaSummaryResponse {
	type?: string;
	description?: string;
	extract?: string;
	thumbnail?: { source?: string };
}

async function fetchWikipediaSummary(
	name: string,
	{ cache, fetchImpl }: { cache?: Cache; fetchImpl: typeof fetch },
): Promise<{
	bio: string | null;
	photo: string | null;
	description: string | null;
}> {
	const trimmed = name.trim();
	if (!trimmed) {
		return { bio: null, photo: null, description: null };
	}
	return await cachedReadThrough(
		cache,
		`person:wiki:v2:${trimmed.toLowerCase()}`,
		PERSON_TTL_MS,
		async () => {
			const url = `${WIKIPEDIA_SUMMARY_API}/${encodeURIComponent(trimmed)}?redirect=true`;
			const data = await fetchJson<WikipediaSummaryResponse>(url, fetchImpl, {
				accept: "application/json",
				"user-agent": WIKIMEDIA_USER_AGENT,
			});
			if (!data) {
				return {
					value: { bio: null, photo: null, description: null },
					keep: false,
				};
			}
			const isPerson =
				data.type === "standard" &&
				(PERSON_HINT.test(data.description ?? "") ||
					PERSON_HINT.test(data.extract ?? ""));
			if (!isPerson) {
				return {
					value: { bio: null, photo: null, description: null },
					keep: true,
				};
			}
			return {
				value: {
					bio: data.extract?.trim() || null,
					photo: data.thumbnail?.source?.trim() || null,
					description: data.description?.trim() || null,
				},
				keep: true,
			};
		},
	);
}

async function enrichSummaryPhoto(
	summary: PersonSummary,
	deps: PersonDataDeps,
	fetchImpl: typeof fetch,
): Promise<PersonSummary> {
	if (summary.photo) {
		return summary;
	}
	if (deps.client && (summary.tmdbId || summary.tvdbId)) {
		const metaId = summary.tmdbId
			? `tmdb:${summary.tmdbId}`
			: `tvdb:${summary.tvdbId}`;
		const addon = await deps.client.getMeta("person", metaId).catch(() => null);
		if (addon?.meta.poster) {
			return { ...summary, photo: addon.meta.poster };
		}
	}
	const wiki = await fetchWikipediaSummary(summary.name, {
		cache: deps.cache,
		fetchImpl,
	});
	return wiki.photo ? { ...summary, photo: wiki.photo } : summary;
}

/**
 * Search for people matching `query`. Priority order:
 * 1) TMDB `/search/person` when `tmdbApiKey` is configured.
 * 2) Installed person-capable addons (e.g. AIOMetadata via `?from=` title `app_extras` or `people_search` + `app_extras`, bypassing Cinemeta).
 * 3) Keyless Wikidata lookup (`en|mul` labels + P4985 TMDB person ID).
 * 4) Wikipedia person summary fallback so `/search` still surfaces the person when TMDB & Wikidata miss.
 */
export async function searchPeople(
	query: string,
	deps: PersonDataDeps = {},
): Promise<PersonSummary[]> {
	const trimmed = query.trim();
	if (!trimmed) {
		return [];
	}
	const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
	const apiKey = deps.tmdbApiKey?.trim() || "";

	if (apiKey) {
		const tmdbHits = await cachedReadThrough(
			deps.cache,
			`person:tmdb:search:${trimmed.toLowerCase()}`,
			SEARCH_TTL_MS,
			async () => {
				const req = tmdbUrl(
					"/search/person",
					{
						query: trimmed,
						include_adult: "false",
						language: deps.language ?? "en-US",
					},
					apiKey,
				);
				const data = await fetchJson<TmdbPersonSearchResponse>(
					req.url,
					fetchImpl,
					req.headers,
				);
				if (!data) {
					return { value: [], keep: false };
				}
				return { value: mapTmdbPersonSearch(data), keep: true };
			},
		);
		if (tmdbHits.length > 0) {
			return tmdbHits;
		}
	}

	const addonHit = await resolvePersonViaAddons(trimmed, deps).catch(
		() => null,
	);
	if (addonHit) {
		return [await enrichSummaryPhoto(addonHit, deps, fetchImpl)];
	}

	const wikiHits = await searchWikidataPeople(trimmed, {
		cache: deps.cache,
		fetchImpl,
	});
	if (wikiHits.length > 0) {
		const [first, ...rest] = wikiHits;
		return [await enrichSummaryPhoto(first, deps, fetchImpl), ...rest];
	}

	const wiki = await fetchWikipediaSummary(trimmed, {
		cache: deps.cache,
		fetchImpl,
	});
	if (wiki.bio || wiki.photo) {
		return [
			{
				id: `name:${trimmed}`,
				tmdbId: null,
				name: trimmed,
				photo: wiki.photo,
				knownFor: wiki.description,
			},
		];
	}
	return [];
}

async function resolvePersonTarget(
	id: string,
	hintName: string | null,
	deps: PersonDataDeps,
): Promise<{
	tmdbId: number | null;
	tvdbId: number | null;
	name: string | null;
}> {
	const parsed = parsePersonRouteId(id);
	const resolvedName = hintName?.trim() || parsed.name || null;
	if (parsed.tmdbId || parsed.tvdbId || !resolvedName) {
		return {
			tmdbId: parsed.tmdbId,
			tvdbId: parsed.tvdbId,
			name: resolvedName,
		};
	}
	const matches = await searchPeople(resolvedName, deps).catch(() => []);
	const lower = resolvedName.toLowerCase();
	const best =
		matches.find((match) => match.name.toLowerCase() === lower) ?? matches[0];
	if (best?.tmdbId || best?.tvdbId) {
		return {
			tmdbId: best.tmdbId,
			tvdbId: best.tvdbId ?? null,
			name: best.name,
		};
	}
	return { tmdbId: null, tvdbId: null, name: resolvedName };
}

async function applyWikipediaFallback(
	detail: PersonDetail | null,
	id: string,
	name: string | null,
	deps: { cache?: Cache; fetchImpl: typeof fetch },
): Promise<PersonDetail | null> {
	if (!name || (detail?.biography && detail.profilePhoto)) {
		return detail;
	}
	const wiki = await fetchWikipediaSummary(name, deps);
	if (detail) {
		return {
			...detail,
			biography: detail.biography ?? wiki.bio,
			profilePhoto: detail.profilePhoto ?? wiki.photo,
		};
	}
	if (!(wiki.bio || wiki.photo)) {
		return null;
	}
	return {
		id,
		tmdbId: null,
		imdbId: null,
		name,
		biography: wiki.bio,
		birthday: null,
		deathday: null,
		placeOfBirth: null,
		profilePhoto: wiki.photo,
		knownFor: null,
		movieCredits: [],
		tvCredits: [],
	};
}

async function fetchAddonPersonDetail(
	canonicalId: string,
	fallbackName: string | null,
	client: PersonDataDeps["client"],
): Promise<PersonDetail | null> {
	if (!client) {
		return null;
	}
	return await client
		.getMeta("person", canonicalId)
		.then((res) => (res ? mapAddonPersonMeta(res.meta, fallbackName) : null))
		.catch(() => null);
}

/**
 * Resolve full person biography, facts, and movie/TV filmography for `/person/[id]`.
 * Combines installed addon `meta` (`type: "person"`, e.g. AIOMetadata) with
 * TMDB `/person/{id}` + `/combined_credits` (when `tmdbApiKey` is set) and a
 * Wikipedia summary fallback when biography or portrait is missing.
 */
export async function pullPersonDetail({
	id,
	hintName = null,
	preferCrew = false,
	from = null,
	deps = {},
}: {
	id: string;
	hintName?: string | null;
	preferCrew?: boolean;
	from?: { type: string; id: string } | null;
	deps?: PersonDataDeps;
}): Promise<PersonDetail | null> {
	const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
	const apiKey = deps.tmdbApiKey?.trim() || "";
	const language = deps.language ?? "en-US";
	const target = await resolvePersonTarget(id, hintName, {
		...deps,
		from: from ?? deps.from ?? null,
	});

	let addonDetail: PersonDetail | null = null;
	let tmdbDetail: PersonDetail | null = null;

	if (target.tmdbId) {
		[addonDetail, tmdbDetail] = await Promise.all([
			fetchAddonPersonDetail(`tmdb:${target.tmdbId}`, target.name, deps.client),
			apiKey
				? fetchTmdbPerson({
						tmdbId: target.tmdbId,
						apiKey,
						language,
						preferCrew,
						cache: deps.cache,
						fetchImpl,
					}).catch(() => null)
				: Promise.resolve(null),
		]);
	} else if (target.tvdbId) {
		addonDetail = await fetchAddonPersonDetail(
			`tvdb:${target.tvdbId}`,
			target.name,
			deps.client,
		);
		if (apiKey && addonDetail?.tmdbId) {
			tmdbDetail = await fetchTmdbPerson({
				tmdbId: addonDetail.tmdbId,
				apiKey,
				language,
				preferCrew,
				cache: deps.cache,
				fetchImpl,
			}).catch(() => null);
		}
	}

	const merged = mergePersonDetails(addonDetail, tmdbDetail, { preferCrew });
	return await applyWikipediaFallback(merged, id, merged?.name ?? target.name, {
		cache: deps.cache,
		fetchImpl,
	});
}
