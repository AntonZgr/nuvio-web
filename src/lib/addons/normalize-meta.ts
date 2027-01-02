import { httpUrlOrNull } from "#lib/core/url.js";
import { normalizeCollection } from "./collection.ts";
import type {
	Meta,
	MetaAppExtras,
	MetaCastMember,
	MetaPreview,
	MetaVideo,
} from "./types.ts";

export function asArray<T>(value: unknown): T[] {
	return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Keep the first entry per key. Addons repeat themselves (an episode listed
 * twice, the same trailer or cast name again, a title on two catalog pages),
 * and every list we render is a keyed `{#each}` : a repeat throws
 * `each_key_duplicate` and takes the page down.
 */
export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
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

export function normalizePreview(raw: MetaPreview): MetaPreview {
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

/** The year(s) a title is from. Not every addon sends `releaseInfo`: some only
 *  have Cinemeta's older `year`, or the full `released` date. */
function releaseYears(raw: {
	releaseInfo?: unknown;
	year?: unknown;
	released?: unknown;
}): string | undefined {
	for (const value of [raw.releaseInfo, raw.year]) {
		const text =
			typeof value === "string" || typeof value === "number"
				? String(value).trim()
				: "";
		if (text) {
			return text;
		}
	}
	return typeof raw.released === "string"
		? /^\d{4}(?=-|$)/.exec(raw.released.trim())?.[0]
		: undefined;
}

export function normalizeMeta(raw: Meta): Meta {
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
		releaseInfo: releaseYears(raw),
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
