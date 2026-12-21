import { pooledMap } from "#lib/core/pool.js";
import { httpUrlOrNull } from "#lib/core/url.js";
import { readJsonCapped, safeFetch } from "#lib/server/safe-fetch.js";
import type { Cache } from "#lib/services/cache.service.js";
import type { Logger } from "#lib/services/index.js";
import { addonCacheKey } from "./cache-key.ts";
import { normalizeCollection } from "./collection.ts";

// Cap on simultaneous upstream addon requests during a fan-out : keeps a
// many-addon profile from bursting well past a sane per-user request rate.
const FANOUT_CONCURRENCY = 6;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

/**
 * How long an addon answer is reused when the addon doesn't say (a
 * `Cache-Control: max-age` wins, capped at a day). Catalogs move the fastest:
 * a trending row, a Trakt watchlist. Streams are never kept: their links are
 * per user and expire.
 */
const CACHE_TTL_MS: Partial<Record<AddonResourceName, number>> = {
	catalog: 10 * 60_000,
	meta: 60 * 60_000,
	subtitles: 60 * 60_000,
	addon_catalog: 6 * 60 * 60_000,
};
const MAX_CACHE_TTL_MS = 24 * 60 * 60_000;

/** How long `response` may be reused, or 0 when it says not to. */
function cacheTtl(response: Response, fallbackMs: number): number {
	const header = response.headers.get("cache-control")?.toLowerCase() ?? "";
	if (/no-store|no-cache/.test(header)) {
		return 0;
	}
	const maxAge = /max-age=(\d+)/.exec(header)?.[1];
	return maxAge === undefined
		? fallbackMs
		: Math.min(Number(maxAge) * 1000, MAX_CACHE_TTL_MS);
}

import {
	type AddonRegistry,
	type CatalogRef,
	type InstalledAddon,
	loadFailure,
} from "./registry.ts";
import type {
	AddonError,
	AddonResourceName,
	CatalogQuery,
	Meta,
	MetaAppExtras,
	MetaCastMember,
	MetaPreview,
	MetaVideo,
	ResourceExtra,
	Stream,
	Subtitle,
} from "./types.ts";

export interface StreamWithSource extends Stream {
	addonId: string;
	addonName: string;
}

export interface SubtitleWithSource extends Subtitle {
	addonId: string;
	addonName: string;
}

/** One addon listed by an `addon_catalog` response : enough to preview + install it. */
export interface AddonCatalogEntry {
	transportUrl: string;
	manifest: {
		id: string;
		name: string;
		version?: string;
		description?: string;
		logo?: string;
		types: string[];
		resources: string[];
	};
}

/** Addon-supplied data : never trust the shape. Drops an entry missing what
 *  installing it needs (a URL) or showing it needs (an id + name). */
function normalizeAddonCatalogEntry(raw: unknown): AddonCatalogEntry | null {
	if (!raw || typeof raw !== "object") {
		return null;
	}
	const entry = raw as { transportUrl?: unknown; manifest?: unknown };
	if (typeof entry.transportUrl !== "string" || !entry.transportUrl) {
		return null;
	}
	const manifest = entry.manifest as
		| {
				id?: unknown;
				name?: unknown;
				version?: unknown;
				description?: unknown;
				logo?: unknown;
				types?: unknown;
				resources?: unknown;
		  }
		| null
		| undefined;
	if (
		!manifest ||
		typeof manifest.id !== "string" ||
		typeof manifest.name !== "string"
	) {
		return null;
	}
	return {
		transportUrl: entry.transportUrl,
		manifest: {
			id: manifest.id,
			name: manifest.name,
			version:
				typeof manifest.version === "string" ? manifest.version : undefined,
			description:
				typeof manifest.description === "string"
					? manifest.description
					: undefined,
			logo: typeof manifest.logo === "string" ? manifest.logo : undefined,
			types: [
				...new Set(
					asArray<unknown>(manifest.types).filter(
						(type): type is string => typeof type === "string",
					),
				),
			],
			resources: [
				...new Set(
					asArray<unknown>(manifest.resources)
						.map((resource) =>
							typeof resource === "string"
								? resource
								: (resource as { name?: unknown } | null)?.name,
						)
						.filter((name): name is string => typeof name === "string"),
				),
			],
		},
	};
}

/** Addon resource request coordinates : everything but which addon serves it. */
interface ResourceRef {
	resource: AddonResourceName;
	type: string;
	id: string;
	extra?: ResourceExtra;
	/** Past whatever cache the addon or a CDN in front of it keeps. */
	fresh?: boolean;
}

function buildResourceUrl(baseUrl: string, ref: ResourceRef): string {
	const base = `${baseUrl}/${ref.resource}/${encodeURIComponent(ref.type)}/${encodeURIComponent(ref.id)}`;
	const segment = ref.extra
		? Object.entries(ref.extra)
				.filter(([, value]) => value !== undefined && value !== "")
				.map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
				.join("&")
		: "";
	return segment ? `${base}/${segment}.json` : `${base}.json`;
}

function asArray<T>(value: unknown): T[] {
	return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Keep the first entry per key. Addons repeat themselves (an episode listed
 * twice, the same trailer or cast name again, a title on two catalog pages),
 * and every list we render is a keyed `{#each}` : a repeat throws
 * `each_key_duplicate` and takes the page down.
 */
function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
	const seen = new Set<string>();
	return items.filter((item) => {
		const k = key(item);
		if (seen.has(k)) {
			return false;
		}
		seen.add(k);
		return true;
	});
}

/** Addons are inconsistent: `genres`/`cast`/`director` come as `string[]`, a comma string, or absent. */
function stringList(value: unknown): string[] {
	if (Array.isArray(value)) {
		return [
			...new Set(
				value.filter((entry): entry is string => typeof entry === "string"),
			),
		];
	}
	if (typeof value === "string" && value.trim()) {
		return [
			...new Set(
				value
					.split(",")
					.map((entry) => entry.trim())
					.filter(Boolean),
			),
		];
	}
	return [];
}

function normalizePreview(raw: MetaPreview): MetaPreview {
	return { ...raw, genres: stringList(raw.genres) };
}

/** Cinemeta names the episode field `name`; the SDK spec calls it `title`. Accept both. */
function normalizeVideo(
	raw: MetaVideo & {
		name?: string;
		number?: number;
		description?: string;
		firstAired?: string;
		imdbRating?: string | number;
	},
): MetaVideo {
	const episode = raw.episode ?? raw.number;
	const rating =
		raw.rating ?? (raw.imdbRating != null ? String(raw.imdbRating) : undefined);
	return {
		...raw,
		title:
			raw.title ||
			raw.name ||
			(episode != null ? `Episode ${episode}` : "Episode"),
		episode,
		overview: raw.overview || raw.description,
		released: raw.released || raw.firstAired,
		rating: rating && rating !== "0" ? rating : undefined,
	};
}

/**
 * Pull people out of `meta.links` (Cinemeta's newer shape puts cast / crew
 * there : `{ name, category, url: "stremio:///search?search=..." }` : and leaves
 * the flat `cast` / `director` / `writer` fields empty).
 */
function peopleFromLinks(links: Meta["links"], category: string): string[] {
	const wanted = category.toLowerCase();
	return [
		...new Set(
			(links ?? [])
				.filter((link) => link.category?.toLowerCase() === wanted)
				.map((link) => link.name.trim())
				.filter(Boolean),
		),
	];
}

function normalizeCastMembers(raw: unknown): MetaCastMember[] {
	const list = asArray<unknown>(raw)
		.map((entry): MetaCastMember | null => {
			if (!entry || typeof entry !== "object") {
				return null;
			}
			const item = entry as {
				name?: unknown;
				character?: unknown;
				photo?: unknown;
				tmdbId?: unknown;
			};
			const name = typeof item.name === "string" ? item.name.trim() : "";
			if (!name) {
				return null;
			}
			const character =
				typeof item.character === "string" && item.character.trim()
					? item.character.trim()
					: null;
			const photo =
				typeof item.photo === "string" ? httpUrlOrNull(item.photo) : null;
			const tmdbId =
				typeof item.tmdbId === "number" &&
				Number.isInteger(item.tmdbId) &&
				item.tmdbId > 0
					? item.tmdbId
					: null;
			return { name, character, photo, tmdbId };
		})
		.filter((entry): entry is MetaCastMember => entry !== null);

	return uniqueBy(list, (member) =>
		member.tmdbId ? `tmdb:${member.tmdbId}` : member.name.toLowerCase(),
	);
}

function normalizeAppExtras(raw: unknown): MetaAppExtras | undefined {
	if (!raw || typeof raw !== "object") {
		return undefined;
	}
	const obj = raw as {
		cast?: unknown;
		directors?: unknown;
		writers?: unknown;
	};
	const cast = normalizeCastMembers(obj.cast);
	const directors = normalizeCastMembers(obj.directors);
	const writers = normalizeCastMembers(obj.writers);
	if (cast.length === 0 && directors.length === 0 && writers.length === 0) {
		return undefined;
	}
	return {
		...(cast.length > 0 ? { cast } : {}),
		...(directors.length > 0 ? { directors } : {}),
		...(writers.length > 0 ? { writers } : {}),
	};
}

function firstNonEmptyList(...lists: string[][]): string[] {
	for (const list of lists) {
		if (list.length > 0) {
			return list;
		}
	}
	return [];
}

function normalizeMeta(raw: Meta): Meta {
	const links = raw.links;
	const cast = stringList(raw.cast);
	const director = stringList(raw.director);
	const writer = stringList(raw.writer);
	const appExtras = normalizeAppExtras(raw.app_extras);
	const credits = Array.isArray(raw.credits)
		? uniqueBy(
				asArray<MetaPreview>(raw.credits).map(normalizePreview),
				(credit) => `${credit.type}:${credit.id}`,
			)
		: undefined;
	const collection = normalizeCollection(raw.collection);
	return {
		...raw,
		genres: stringList(raw.genres),
		cast: firstNonEmptyList(
			cast,
			peopleFromLinks(links, "Cast"),
			appExtras?.cast?.map((member) => member.name) ?? [],
		),
		director: firstNonEmptyList(
			director,
			peopleFromLinks(links, "Directors"),
			appExtras?.directors?.map((member) => member.name) ?? [],
		),
		writer: firstNonEmptyList(
			writer,
			peopleFromLinks(links, "Writers"),
			appExtras?.writers?.map((member) => member.name) ?? [],
		),
		...(appExtras ? { app_extras: appExtras } : {}),
		...(credits ? { credits } : {}),
		...(collection ? { collection } : { collection: undefined }),
		videos: uniqueBy(
			asArray<
				MetaVideo & { name?: string; number?: number; description?: string }
			>(raw.videos).map(normalizeVideo),
			(video) => video.id,
		),
		trailerStreams: uniqueBy(
			asArray<{ title?: string; ytId?: unknown } | null>(
				raw.trailerStreams,
			).filter(
				(trailer): trailer is { title?: string; ytId: string } =>
					typeof trailer?.ytId === "string" && trailer.ytId !== "",
			),
			(trailer) => trailer.ytId,
		),
	};
}

/** `tt0213338`, `tmdb:123`, `kitsu:1` out of a title or episode id; null for anything else. */
function titleKey(id: unknown): string | null {
	if (typeof id !== "string") {
		return null;
	}
	const match = id.match(/^(tt\d+|(?:tmdb|kitsu):\d+)(?::|$)/);
	return match ? match[1] : null;
}

function idScheme(key: string): string {
	return key.startsWith("tt") ? "tt" : key.slice(0, key.indexOf(":"));
}

/**
 * True when the meta names a *different* title in the requested id's scheme
 * (an addon answering Cowboy Bebop 1998's `tt0213338` with the 2021 remake's
 * `tt1267295`). A meta with no comparable id doesn't contradict anything.
 */
function contradicts(meta: Meta, requestedId: string): boolean {
	const wanted = titleKey(requestedId);
	if (!wanted) {
		return false;
	}
	const scheme = idScheme(wanted);
	const keys = [meta.id, meta.imdb_id]
		.map(titleKey)
		.filter((key): key is string => key !== null && idScheme(key) === scheme);
	return keys.length > 0 && !keys.includes(wanted);
}

export interface AddonClientOptions {
	timeoutMs?: number;
	logger?: Pick<Logger, "warn">;
	/** Where addon answers are kept between requests; none, nothing is. */
	cache?: Cache;
}

export class AddonClient {
	private readonly timeoutMs: number;
	private readonly logger?: Pick<Logger, "warn">;
	private readonly cache?: Cache;

	constructor(
		private readonly registry: AddonRegistry,
		private readonly fetchImpl: typeof fetch,
		{ timeoutMs = 15_000, logger, cache }: AddonClientOptions = {},
	) {
		this.timeoutMs = timeoutMs;
		this.logger = logger;
		this.cache = cache;
	}

	private unlistedCatalogRef(
		addonId: string,
		type: string,
		id: string,
	): CatalogRef | undefined {
		const addon = this.registry.findAddon(addonId);
		if (!addon) {
			return undefined;
		}
		const servesCatalog = addon.manifest.resources.some(
			(entry) => (typeof entry === "string" ? entry : entry.name) === "catalog",
		);
		return servesCatalog
			? { addon, addonId, catalog: { type, id } }
			: undefined;
	}

	async getCatalog(
		query: CatalogQuery,
		addonId?: string,
	): Promise<{ metas: MetaPreview[]; from: CatalogRef } | null> {
		const ref = addonId
			? (this.registry.findCatalog(addonId, query.type, query.id) ??
				(query.allowUnlisted
					? this.unlistedCatalogRef(addonId, query.type, query.id)
					: undefined))
			: this.registry
					.catalogs()
					.find(
						(entry) =>
							entry.catalog.type === query.type &&
							entry.catalog.id === query.id,
					);
		if (!ref) {
			return null;
		}

		const extra: ResourceExtra = {};
		if (query.search) {
			extra.search = query.search;
		}
		if (query.genre) {
			extra.genre = query.genre;
		}
		if (query.skip) {
			extra.skip = query.skip;
		}

		const data = await this.request(ref.addon, {
			resource: "catalog",
			type: query.type,
			id: query.id,
			extra,
		});
		return {
			metas: uniqueBy(
				asArray<MetaPreview>((data as { metas?: unknown } | null)?.metas).map(
					normalizePreview,
				),
				(meta) => `${meta.type}:${meta.id}`,
			),
			from: ref,
		};
	}

	async getMeta(
		type: string,
		id: string,
		addonId?: string,
	): Promise<{ meta: Meta; addon: InstalledAddon } | null> {
		// Every provider starts at once, then they are awaited in registry order:
		// the answer is the highest-priority provider with a meta, and it lands
		// the moment that provider does, not when the slowest one gives up (up
		// to the 15 s timeout). A failure just hands priority to the next one,
		// and so does a meta for a different title than the one asked for; that
		// one is kept only as a last resort. When `addonId` is set, only that
		// specific installed addon is queried (bypassing higher-priority addons
		// like Cinemeta).
		const providers = this.registry
			.providersFor("meta", type, id)
			.filter((addon) => !addonId || this.registry.idOf(addon) === addonId);
		const pending = providers.map((addon) =>
			this.request(addon, { resource: "meta", type, id }).catch(() => null),
		);
		let fallback: { meta: Meta; addon: InstalledAddon } | null = null;
		for (const [index, response] of pending.entries()) {
			// biome-ignore lint/performance/noAwaitInLoops: the requests already run concurrently; awaiting in order is what makes priority win without waiting on the rest
			const meta = ((await response) as { meta?: Meta } | null)?.meta;
			if (!meta) {
				continue;
			}
			const addon = providers[index];
			if (!contradicts(meta, id)) {
				return { meta: normalizeMeta(meta), addon };
			}
			this.logger?.warn("Addon meta is for a different title, skipped", {
				addon: addon.manifest.id,
				requested: id,
				got: meta.imdb_id ?? meta.id,
			});
			fallback ??= { meta: normalizeMeta(meta), addon };
		}
		return fallback;
	}

	async getStreams(
		type: string,
		id: string,
		fresh = false,
	): Promise<{ streams: StreamWithSource[]; errors: AddonError[] }> {
		const { items, errors } = await this.fanOut(
			{ resource: "stream", type, id, fresh },
			(addon, data) =>
				asArray<Stream>((data as { streams?: unknown } | null)?.streams).map(
					(stream) => ({
						...stream,
						addonId: this.registry.idOf(addon),
						addonName: addon.manifest.name,
					}),
				),
		);
		return { streams: items, errors };
	}

	async getSubtitles(
		type: string,
		id: string,
		extra?: ResourceExtra,
	): Promise<{ subtitles: SubtitleWithSource[]; errors: AddonError[] }> {
		const { items, errors } = await this.fanOut(
			{ resource: "subtitles", type, id, extra },
			(addon, data) =>
				asArray<Subtitle>(
					(data as { subtitles?: unknown } | null)?.subtitles,
				).map((subtitle) => ({
					...subtitle,
					addonId: this.registry.idOf(addon),
					addonName: addon.manifest.name,
				})),
		);
		return { subtitles: items, errors };
	}

	/**
	 * One `addon_catalog` : an addon-hosted directory of *other* addons (a
	 * community repository, say). Unlike `getCatalog` / `fanOut`, this targets
	 * one specific addon's specific catalog; the caller already knows which
	 * one from `AddonRegistry.addonCatalogs()`.
	 */
	async getAddonCatalog(
		addonId: string,
		type: string,
		id: string,
	): Promise<{ addons: AddonCatalogEntry[] } | null> {
		const ref = this.registry.findAddonCatalog(addonId, type, id);
		if (!ref) {
			return null;
		}
		const data = await this.request(ref.addon, {
			resource: "addon_catalog",
			type,
			id,
		});
		return {
			addons: uniqueBy(
				asArray<unknown>((data as { addons?: unknown } | null)?.addons)
					.map(normalizeAddonCatalogEntry)
					.filter((entry): entry is AddonCatalogEntry => entry !== null),
				(entry) => entry.transportUrl,
			),
		};
	}

	private async fanOut<T>(
		ref: ResourceRef,
		map: (addon: InstalledAddon, data: unknown) => T[],
	): Promise<{ items: T[]; errors: AddonError[] }> {
		const providers = this.registry.providersFor(
			ref.resource,
			ref.type,
			ref.id,
		);
		const errors: AddonError[] = [];

		const batches = await pooledMap(
			providers,
			FANOUT_CONCURRENCY,
			async (addon) => {
				try {
					const data = await this.request(addon, ref);
					return map(addon, data);
				} catch (error) {
					this.logger?.warn("Addon request failed", {
						addon: addon.manifest.id,
						resource: ref.resource,
						error: String(error),
					});
					errors.push({
						addonUrl: addon.url,
						addonName: addon.manifest.name,
						resource: ref.resource,
						reason: loadFailure(error),
					});
					return [] as T[];
				}
			},
		);

		return { items: batches.flat(), errors };
	}

	/**
	 * Every answer but a stream list is kept in the cache, keyed by its URL.
	 * Stream lists carry per-user links that expire, so they always go to the
	 * addon (and only they can ask for `fresh`).
	 */
	private async request(
		addon: InstalledAddon,
		ref: ResourceRef,
	): Promise<unknown> {
		const url = new URL(buildResourceUrl(addon.baseUrl, ref));
		const ttl =
			ref.resource === "stream" ? undefined : CACHE_TTL_MS[ref.resource];
		const cache = ttl === undefined ? undefined : this.cache;
		const key = addonCacheKey(ref.resource, url.href);
		if (cache) {
			const cached = await cache.get(key);
			if (cached !== undefined) {
				return cached;
			}
		}
		const headers: Record<string, string> = { accept: "application/json" };
		// No addon protocol for it: the no-cache headers reach an addon or proxy
		// that honours them, the unique query string misses a CDN's cached copy.
		if (ref.fresh) {
			url.searchParams.set("nocache", String(Date.now()));
			headers["cache-control"] = "no-cache";
			headers.pragma = "no-cache";
		}
		const response = await safeFetch(
			url.href,
			this.fetchImpl,
			{
				headers,
				signal: AbortSignal.timeout(this.timeoutMs),
			},
			{ allowHttp: true },
		);
		if (!response.ok) {
			throw new Error(`${ref.resource} request failed with ${response.status}`);
		}
		const data = await readJsonCapped(response, MAX_RESPONSE_BYTES);
		const keepFor = cache ? cacheTtl(response, ttl ?? 0) : 0;
		if (cache && keepFor > 0) {
			await cache.set(key, data, keepFor);
		}
		return data;
	}
}
