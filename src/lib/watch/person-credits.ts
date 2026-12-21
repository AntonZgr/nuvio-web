import type { MetaPreview } from "#lib/addons/index.js";
import { httpUrlOrNull } from "#lib/core/url.js";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export interface TmdbPersonCreditItem {
	id: number;
	title?: string | null;
	name?: string | null;
	original_title?: string | null;
	original_name?: string | null;
	media_type?: string | null;
	poster_path?: string | null;
	backdrop_path?: string | null;
	release_date?: string | null;
	first_air_date?: string | null;
	character?: string | null;
	job?: string | null;
	department?: string | null;
	genre_ids?: number[] | null;
	vote_average?: number | null;
	vote_count?: number | null;
	popularity?: number | null;
	overview?: string | null;
}

export function tmdbImageUrl(
	path: string | null | undefined,
	size: "w500" | "w780" | "w1280" | "h632" = "w500",
): string | null {
	if (!path || typeof path !== "string") {
		return null;
	}
	const trimmed = path.trim();
	if (!trimmed) {
		return null;
	}
	if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
		return httpUrlOrNull(trimmed);
	}
	return `${TMDB_IMAGE_BASE}/${size}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

export function releaseYearSortKey(
	releaseInfo: string | null | undefined,
): number {
	const year = Number.parseInt((releaseInfo ?? "").trim().slice(0, 4), 10);
	return Number.isFinite(year) ? year : 0;
}

export function dedupeAndSortCredits(items: MetaPreview[]): MetaPreview[] {
	const seen = new Set<string>();
	const out: MetaPreview[] = [];
	for (const item of items) {
		const key = `${item.type}:${item.id}`;
		if (!seen.has(key)) {
			seen.add(key);
			out.push(item);
		}
	}
	return out.sort((a, b) => {
		const yearDiff =
			releaseYearSortKey(b.releaseInfo) - releaseYearSortKey(a.releaseInfo);
		if (yearDiff !== 0) {
			return yearDiff;
		}
		const voteDiff = (b.voteCount ?? 0) - (a.voteCount ?? 0);
		if (voteDiff !== 0) {
			return voteDiff;
		}
		const popDiff = (b.popularity ?? 0) - (a.popularity ?? 0);
		if (popDiff !== 0) {
			return popDiff;
		}
		const ratingA = Number(a.imdbRating ?? 0) || 0;
		const ratingB = Number(b.imdbRating ?? 0) || 0;
		return ratingB - ratingA;
	});
}

export function normalizeAddonCredit(
	raw: MetaPreview & { year?: string | number; released?: string },
): MetaPreview | null {
	if (raw.type !== "movie" && raw.type !== "series") {
		return null;
	}
	const releaseInfo =
		raw.releaseInfo?.trim() ||
		(raw.year != null ? String(raw.year).trim() : "") ||
		raw.released?.trim().slice(0, 4) ||
		undefined;
	return {
		id: raw.id,
		type: raw.type,
		name: raw.name,
		poster: httpUrlOrNull(raw.poster) ?? undefined,
		posterShape: raw.posterShape,
		background: httpUrlOrNull(raw.background) ?? undefined,
		logo: httpUrlOrNull(raw.logo) ?? undefined,
		description: raw.description,
		releaseInfo,
		imdbRating: raw.imdbRating,
		genres: raw.genres ?? [],
		...(raw.creditKind ? { creditKind: raw.creditKind } : {}),
		...(raw.roleLabel ? { roleLabel: raw.roleLabel } : {}),
		...(raw.voteCount != null ? { voteCount: raw.voteCount } : {}),
		...(raw.popularity != null ? { popularity: raw.popularity } : {}),
	};
}

function creditTitle(
	credit: TmdbPersonCreditItem,
	mediaType: "movie" | "tv",
): string | null {
	const raw =
		mediaType === "tv"
			? (credit.name ??
				credit.title ??
				credit.original_name ??
				credit.original_title)
			: (credit.title ??
				credit.name ??
				credit.original_title ??
				credit.original_name);
	return raw?.trim() || null;
}

// Talk, news and reality shows where an actor appears as themselves.
const UNSCRIPTED_TV_GENRES = new Set([10_763, 10_764, 10_767]);
const DOCUMENTARY_GENRE = 99;
const AS_THEMSELVES = /^(self|himself|herself|themselves|themself)\b/i;

function playsThemselves(
	credit: TmdbPersonCreditItem,
	mediaType: "movie" | "tv",
): boolean {
	const genres = credit.genre_ids ?? [];
	const character = credit.character?.trim() ?? "";
	if (
		mediaType === "tv" &&
		genres.some((genre) => UNSCRIPTED_TV_GENRES.has(genre))
	) {
		return true;
	}
	if (
		genres.includes(DOCUMENTARY_GENRE) &&
		(!character || /^(self|him|her|them)/i.test(character))
	) {
		return true;
	}
	return AS_THEMSELVES.test(character);
}

const JOB_PRIORITY: Record<string, number> = {
	Director: 1,
	Creator: 2,
	Writer: 3,
	Screenplay: 4,
	Story: 5,
	"Executive Producer": 6,
	Producer: 7,
	"Original Music Composer": 8,
};

function formatRoleLabel(
	jobs: string[],
	characters: string[],
	hasCast: boolean,
): string | undefined {
	const sortedJobs = [...new Set(jobs)].sort(
		(a, b) => (JOB_PRIORITY[a] ?? 50) - (JOB_PRIORITY[b] ?? 50),
	);
	const uniqueChars = [...new Set(characters)];
	const parts: string[] = [];
	if (sortedJobs.length > 0) {
		parts.push(sortedJobs.slice(0, 3).join(", "));
	}
	if (uniqueChars.length > 0) {
		parts.push(uniqueChars.slice(0, 2).join(" / "));
	} else if (hasCast && sortedJobs.length === 0) {
		parts.push("Actor");
	}
	return parts.length > 0 ? parts.join(" · ") : undefined;
}

function mapSingleTmdbCredit(
	credit: TmdbPersonCreditItem,
	mediaType: "movie" | "tv",
): MetaPreview | null {
	if (credit.media_type !== mediaType || !credit.id || !credit.poster_path) {
		return null;
	}
	const title = creditTitle(credit, mediaType);
	if (!title) {
		return null;
	}
	const targetType = mediaType === "tv" ? "series" : "movie";
	const rawDate =
		mediaType === "tv" ? credit.first_air_date : credit.release_date;
	const releaseInfo = rawDate?.trim().slice(0, 4) || undefined;
	const rating =
		typeof credit.vote_average === "number" && credit.vote_average > 0
			? Number(credit.vote_average.toFixed(1))
			: undefined;
	return {
		id: `tmdb:${credit.id}`,
		type: targetType,
		name: title,
		poster: tmdbImageUrl(credit.poster_path, "w500") ?? undefined,
		posterShape: "poster",
		background: tmdbImageUrl(credit.backdrop_path, "w1280") ?? undefined,
		description: credit.overview?.trim() || undefined,
		releaseInfo,
		imdbRating: rating,
		genres: [],
		...(typeof credit.vote_count === "number"
			? { voteCount: credit.vote_count }
			: {}),
		...(typeof credit.popularity === "number"
			? { popularity: credit.popularity }
			: {}),
	};
}

export function mergeTmdbCredits(
	cast: TmdbPersonCreditItem[],
	crew: TmdbPersonCreditItem[],
	mediaType: "movie" | "tv",
): MetaPreview[] {
	interface CreditBucket {
		preview: MetaPreview;
		hasCast: boolean;
		hasCrew: boolean;
		jobs: string[];
		characters: string[];
	}
	const buckets = new Map<string, CreditBucket>();

	const ensureBucket = (credit: TmdbPersonCreditItem): CreditBucket | null => {
		const preview = mapSingleTmdbCredit(credit, mediaType);
		if (!preview) {
			return null;
		}
		const key = `${preview.type}:${preview.id}`;
		let bucket = buckets.get(key);
		if (!bucket) {
			bucket = {
				preview,
				hasCast: false,
				hasCrew: false,
				jobs: [],
				characters: [],
			};
			buckets.set(key, bucket);
		} else {
			bucket.preview.voteCount = Math.max(
				bucket.preview.voteCount ?? 0,
				preview.voteCount ?? 0,
			);
			bucket.preview.popularity = Math.max(
				bucket.preview.popularity ?? 0,
				preview.popularity ?? 0,
			);
		}
		return bucket;
	};

	for (const credit of cast) {
		if (playsThemselves(credit, mediaType)) {
			continue;
		}
		const bucket = ensureBucket(credit);
		if (!bucket) {
			continue;
		}
		bucket.hasCast = true;
		const character = credit.character?.trim();
		if (character) {
			bucket.characters.push(character);
		}
	}

	for (const credit of crew) {
		const bucket = ensureBucket(credit);
		if (!bucket) {
			continue;
		}
		bucket.hasCrew = true;
		const role = credit.job?.trim() || credit.department?.trim();
		if (role) {
			bucket.jobs.push(role);
		}
	}

	const merged = [...buckets.values()].map(
		({ preview, hasCast, hasCrew, jobs, characters }): MetaPreview => {
			const creditKind: MetaPreview["creditKind"] =
				hasCast && hasCrew ? "both" : hasCrew ? "crew" : "cast";
			const roleLabel = formatRoleLabel(jobs, characters, hasCast);
			return {
				...preview,
				creditKind,
				...(roleLabel ? { roleLabel } : {}),
			};
		},
	);
	return dedupeAndSortCredits(merged);
}

function normalizeMatchTitle(name: string): string {
	return name
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

interface TmdbCreditIndex {
	byId: Map<string, MetaPreview>;
	byTitleYear: Map<string, MetaPreview>;
	byTitle: Map<string, MetaPreview | null>;
}

function buildTmdbIndex(tmdbCredits: MetaPreview[]): TmdbCreditIndex {
	const byId = new Map<string, MetaPreview>();
	const byTitleYear = new Map<string, MetaPreview>();
	const byTitle = new Map<string, MetaPreview | null>();

	for (const credit of tmdbCredits) {
		byId.set(`${credit.type}:${credit.id}`, credit);
		const norm = normalizeMatchTitle(credit.name);
		if (!norm) {
			continue;
		}
		const year = releaseYearSortKey(credit.releaseInfo);
		if (year > 0) {
			byTitleYear.set(`${credit.type}:${norm}:${year}`, credit);
		}
		const titleKey = `${credit.type}:${norm}`;
		byTitle.set(titleKey, byTitle.has(titleKey) ? null : credit);
	}
	return { byId, byTitleYear, byTitle };
}

function findTmdbMatch(
	addonItem: MetaPreview,
	index: TmdbCreditIndex,
): MetaPreview | undefined {
	const exact = index.byId.get(`${addonItem.type}:${addonItem.id}`);
	if (exact) {
		return exact;
	}
	const norm = normalizeMatchTitle(addonItem.name);
	if (!norm) {
		return undefined;
	}
	const year = releaseYearSortKey(addonItem.releaseInfo);
	if (year > 0) {
		const yearMatch = index.byTitleYear.get(
			`${addonItem.type}:${norm}:${year}`,
		);
		if (yearMatch) {
			return yearMatch;
		}
	}
	return index.byTitle.get(`${addonItem.type}:${norm}`) ?? undefined;
}

function mergeSingleCredit(
	addonItem: MetaPreview,
	tmdbMatch: MetaPreview,
): MetaPreview {
	return {
		...tmdbMatch,
		...addonItem,
		poster: addonItem.poster ?? tmdbMatch.poster,
		background: addonItem.background ?? tmdbMatch.background,
		description: addonItem.description ?? tmdbMatch.description,
		releaseInfo: addonItem.releaseInfo ?? tmdbMatch.releaseInfo,
		imdbRating: addonItem.imdbRating ?? tmdbMatch.imdbRating,
		creditKind: addonItem.creditKind ?? tmdbMatch.creditKind,
		roleLabel: addonItem.roleLabel ?? tmdbMatch.roleLabel,
		voteCount: addonItem.voteCount ?? tmdbMatch.voteCount,
		popularity: addonItem.popularity ?? tmdbMatch.popularity,
	};
}

export function mergeCreditLists(
	addonCredits: MetaPreview[],
	tmdbCredits: MetaPreview[],
): MetaPreview[] {
	if (addonCredits.length === 0) {
		return tmdbCredits;
	}
	if (tmdbCredits.length === 0) {
		return addonCredits;
	}

	const index = buildTmdbIndex(tmdbCredits);
	const matchedTmdb = new Set<MetaPreview>();
	const merged = addonCredits.map((addonItem) => {
		const tmdbMatch = findTmdbMatch(addonItem, index);
		if (!tmdbMatch) {
			return addonItem;
		}
		matchedTmdb.add(tmdbMatch);
		return mergeSingleCredit(addonItem, tmdbMatch);
	});

	for (const tmdbItem of tmdbCredits) {
		if (!matchedTmdb.has(tmdbItem)) {
			merged.push(tmdbItem);
		}
	}

	return dedupeAndSortCredits(merged);
}
