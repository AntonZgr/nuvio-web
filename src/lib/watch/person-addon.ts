import type { AddonClient, AddonRegistry } from "#lib/addons/index.js";
import {
	matchPersonInMetaExtras,
	type PersonSummary,
	parsePersonRouteId,
} from "./person.ts";

export interface AddonPersonDeps {
	client?:
		| (Pick<AddonClient, "getMeta"> & Partial<Pick<AddonClient, "getCatalog">>)
		| null;
	registry?: Pick<
		AddonRegistry,
		"idOf" | "personMetaAddons" | "personSearchCatalogs" | "providersFor"
	> | null;
	from?: { type: string; id: string } | null;
}

async function resolvePersonFromOriginTitle(
	query: string,
	from: { type: string; id: string },
	client: NonNullable<AddonPersonDeps["client"]>,
	registry: NonNullable<AddonPersonDeps["registry"]>,
): Promise<PersonSummary | null> {
	const targetAddons = registry.personMetaAddons();
	const candidates =
		targetAddons.length > 0
			? targetAddons
			: registry.providersFor("meta", from.type, from.id).slice(1);
	for (const addon of candidates) {
		// biome-ignore lint/performance/noAwaitInLoops: stop at first person-capable addon match
		const res = await client
			.getMeta(from.type, from.id, registry.idOf(addon))
			.catch(() => null);
		const matched = matchPersonInMetaExtras(res?.meta, query);
		if (matched) {
			return {
				id: `tmdb:${matched.tmdbId}`,
				tmdbId: matched.tmdbId,
				name: matched.name,
				photo: matched.photo,
				knownFor: matched.knownFor,
			};
		}
	}
	return null;
}

function toDirectPersonSummary(item: {
	type: string;
	id: string;
	name: string;
	poster?: string;
}): PersonSummary | null {
	if (item.type !== "person") {
		return null;
	}
	const parsed = parsePersonRouteId(item.id);
	if (!(parsed.tmdbId || parsed.tvdbId)) {
		return null;
	}
	return {
		id: parsed.tmdbId ? `tmdb:${parsed.tmdbId}` : `tvdb:${parsed.tvdbId}`,
		tmdbId: parsed.tmdbId,
		...(parsed.tvdbId ? { tvdbId: parsed.tvdbId } : {}),
		name: item.name,
		photo: item.poster ?? null,
		knownFor: null,
	};
}

function firstDirectPersonCatalogHit(
	catalogHits: Array<{
		addonId: string;
		metas: Array<{ type: string; id: string; name: string; poster?: string }>;
	}>,
): PersonSummary | null {
	for (const hit of catalogHits) {
		for (const item of hit.metas) {
			const summary = toDirectPersonSummary(item);
			if (summary) {
				return summary;
			}
		}
	}
	return null;
}

function collectProbeTitles(
	catalogHits: Array<{
		addonId: string;
		metas: Array<{ type: string; id: string }>;
	}>,
): Array<{ addonId: string; type: string; id: string }> {
	const seen = new Set<string>();
	const probes: Array<{ addonId: string; type: string; id: string }> = [];
	for (const hit of catalogHits) {
		for (const item of hit.metas) {
			if (item.type !== "movie" && item.type !== "series") {
				continue;
			}
			const key = `${hit.addonId}:${item.type}:${item.id}`;
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			probes.push({ addonId: hit.addonId, type: item.type, id: item.id });
			if (probes.length >= 2) {
				return probes;
			}
		}
	}
	return probes;
}

/**
 * Resolve a person's TMDB ID and portrait directly from installed addons
 * (e.g. AIOMetadata): first using the origin title's `app_extras` on
 * person-capable addons (bypassing higher-priority addons like Cinemeta),
 * then via `people_search` catalogs + the matching addon's title `app_extras`.
 */
export async function resolvePersonViaAddons(
	query: string,
	deps: AddonPersonDeps,
): Promise<PersonSummary | null> {
	const client = deps.client;
	const registry = deps.registry;
	if (!(client && registry)) {
		return null;
	}

	const from = deps.from;
	if (from?.type && from.id) {
		const fromHit = await resolvePersonFromOriginTitle(
			query,
			from,
			client,
			registry,
		);
		if (fromHit) {
			return fromHit;
		}
	}

	if (!client.getCatalog) {
		return null;
	}
	const searchCatalogs = registry.personSearchCatalogs();
	if (searchCatalogs.length === 0) {
		return null;
	}

	const catalogHits = await Promise.all(
		searchCatalogs.map(async (ref) => {
			const result = await client
				.getCatalog?.(
					{ type: ref.catalog.type, id: ref.catalog.id, search: query },
					ref.addonId,
				)
				.catch(() => null);
			return { addonId: ref.addonId, metas: result?.metas ?? [] };
		}),
	);

	const direct = firstDirectPersonCatalogHit(catalogHits);
	if (direct) {
		return direct;
	}

	const probeMetas = await Promise.all(
		collectProbeTitles(catalogHits).map((probe) =>
			client.getMeta(probe.type, probe.id, probe.addonId).catch(() => null),
		),
	);
	for (const res of probeMetas) {
		const matched = matchPersonInMetaExtras(res?.meta, query);
		if (matched) {
			return {
				id: `tmdb:${matched.tmdbId}`,
				tmdbId: matched.tmdbId,
				name: matched.name,
				photo: matched.photo,
				knownFor: matched.knownFor,
			};
		}
	}
	return null;
}
