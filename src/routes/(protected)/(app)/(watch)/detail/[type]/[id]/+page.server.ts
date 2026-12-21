import {
	collectionBatch,
	collectionMeta,
	similarToTitle,
	titleMeta,
} from "#lib/addons/server.js";
import { CACHE } from "#lib/services/index.js";
import { profileData } from "#lib/userdata/server.js";
import {
	type TitleProgress,
	titleContentIds,
	titleProgressFor,
} from "#lib/watch/playback-context.js";
import { pullNextToAir, pullProgressRows } from "#lib/watch/watch-data.js";
import type { PageServerLoad } from "./$types";

const INITIAL_COLLECTION_ROWS = 8;

export const load: PageServerLoad = ({ params, locals, fetch }) => {
	const { type, id } = params;
	const isCollection = type === "collection";

	// Streamed (unawaited): navigation completes on the shell and the hero
	// fills in behind its skeleton. Resolving here rather than in a client
	// query means the addon fetch starts on the server as soon as the URL is
	// known, instead of after the page has shipped, hydrated, and made a
	// second round trip. `null` marks "no addon had it" : the page shows its
	// own not-found state.
	const meta = (
		isCollection
			? collectionMeta(type, id)
			: titleMeta(type, id).then((result) =>
					result ? { ...result, addonId: "" } : null,
				)
	).catch(() => null);

	if (isCollection) {
		const collectionSlots = meta
			.then((result) => {
				const sources = result?.meta.collection?.sources ?? [];
				if (!(result?.addonId && sources.length > 0)) {
					return [];
				}
				return collectionBatch(
					result.addonId,
					sources.slice(0, INITIAL_COLLECTION_ROWS),
				);
			})
			.catch(() => []);

		return {
			type,
			id,
			meta,
			collectionSlots,
			similar: Promise.resolve({ metas: [] }),
			nextToAir: Promise.resolve(null),
			progress: Promise.resolve({} as TitleProgress),
		};
	}

	// Chained off the same promise so "more like this" doesn't need the genres
	// to reach the browser first.
	const similar = meta
		.then((result) =>
			result
				? similarToTitle(type, id, result.meta.genres ?? [])
				: { metas: [] },
		)
		.catch(() => ({ metas: [] }));

	// Chained the same way: the meta answers when it lists an unaired episode,
	// and TVmaze only when it has run out.
	const nextToAir = meta
		.then((result) =>
			pullNextToAir(result?.meta ?? null, {
				cache: locals.services.get(CACHE),
			}),
		)
		.catch(() => null);

	// Started now, alongside the meta, and joined to it once both land: which
	// rows belong to this title (URL id or `tmdb:…` episode ids) is only
	// decidable against the meta's videos. The page reads the sync store
	// instead once it's authoritative.
	const data = profileData(locals, fetch);
	const rows = pullProgressRows(data).catch(() => []);
	const progress = meta
		.then(async (result) => {
			const videos = result?.meta.videos;
			const history = await data
				.historyOf(titleContentIds(type, id, videos))
				.catch(() => []);
			return titleProgressFor(await rows, type, id, { videos, history });
		})
		.catch((): TitleProgress => ({}));

	return {
		type,
		id,
		meta,
		collectionSlots: Promise.resolve([]),
		similar,
		nextToAir,
		progress,
	};
};
