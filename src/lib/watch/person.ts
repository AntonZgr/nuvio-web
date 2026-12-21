import type { Meta, MetaCastMember, MetaPreview } from "#lib/addons/index.js";
import { httpUrlOrNull } from "#lib/core/url.js";
import {
	dedupeAndSortCredits,
	mergeCreditLists,
	mergeTmdbCredits,
	normalizeAddonCredit,
	releaseYearSortKey,
	type TmdbPersonCreditItem,
	tmdbImageUrl,
} from "./person-credits.ts";

export { releaseYearSortKey, type TmdbPersonCreditItem, tmdbImageUrl };

export interface PersonSummary {
	id: string;
	tmdbId: number | null;
	tvdbId?: number | null;
	name: string;
	photo: string | null;
	knownFor: string | null;
}

export interface PersonDetail {
	id: string;
	tmdbId: number | null;
	tvdbId?: number | null;
	imdbId: string | null;
	name: string;
	biography: string | null;
	birthday: string | null;
	deathday: string | null;
	placeOfBirth: string | null;
	profilePhoto: string | null;
	knownFor: string | null;
	movieCredits: MetaPreview[];
	tvCredits: MetaPreview[];
}

export interface TmdbPersonResponse {
	id: number;
	name?: string | null;
	biography?: string | null;
	birthday?: string | null;
	deathday?: string | null;
	place_of_birth?: string | null;
	profile_path?: string | null;
	known_for_department?: string | null;
	imdb_id?: string | null;
}

export interface TmdbPersonCreditsResponse {
	cast?: TmdbPersonCreditItem[] | null;
	crew?: TmdbPersonCreditItem[] | null;
}

export interface TmdbPersonSearchResult {
	id: number;
	name?: string | null;
	profile_path?: string | null;
	known_for_department?: string | null;
	popularity?: number | null;
	known_for?: Array<{ title?: string | null; name?: string | null }> | null;
}

export interface TmdbPersonSearchResponse {
	results?: TmdbPersonSearchResult[] | null;
}

export function parsePersonRouteId(rawId: string): {
	tmdbId: number | null;
	tvdbId: number | null;
	name: string | null;
} {
	const trimmed = rawId.trim();
	const tmdbMatch = /^(?:tmdb:)?(\d+)$/i.exec(trimmed);
	if (tmdbMatch) {
		const num = Number(tmdbMatch[1]);
		if (Number.isInteger(num) && num > 0) {
			return { tmdbId: num, tvdbId: null, name: null };
		}
	}
	const tvdbMatch = /^tvdb:(\d+)$/i.exec(trimmed);
	if (tvdbMatch) {
		const num = Number(tvdbMatch[1]);
		if (Number.isInteger(num) && num > 0) {
			return { tmdbId: null, tvdbId: num, name: null };
		}
	}
	if (/^name:/i.test(trimmed)) {
		const name = trimmed.slice(5).trim();
		return { tmdbId: null, tvdbId: null, name: name || null };
	}
	return { tmdbId: null, tvdbId: null, name: trimmed || null };
}

export function personRoutePath(target: {
	tmdbId?: number | null;
	tvdbId?: number | null;
	name: string;
	preferCrew?: boolean;
	from?: { type: string; id: string } | null;
}): `person/${string}` {
	const hasNumericId =
		(target.tmdbId != null && target.tmdbId > 0) ||
		(target.tvdbId != null && target.tvdbId > 0);
	const slug =
		target.tmdbId && target.tmdbId > 0
			? `tmdb:${target.tmdbId}`
			: target.tvdbId && target.tvdbId > 0
				? `tvdb:${target.tvdbId}`
				: `name:${target.name.trim()}`;
	const params = new URLSearchParams();
	if (hasNumericId && target.name.trim()) {
		params.set("name", target.name.trim());
	}
	if (target.preferCrew) {
		params.set("preferCrew", "1");
	}
	if (!hasNumericId && target.from?.type && target.from.id) {
		params.set("from", `${target.from.type}:${target.from.id}`);
	}
	const query = params.toString();
	return query
		? `person/${encodeURIComponent(slug)}?${query}`
		: `person/${encodeURIComponent(slug)}`;
}

function normalizePersonName(value: string): string {
	return value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
}

interface MetaExtrasMatch {
	name: string;
	tmdbId: number;
	photo: string | null;
	knownFor: string | null;
}

function matchMemberGroup(
	members: MetaCastMember[] | undefined,
	knownFor: string,
	target: string,
	targetWords: string[],
): { exact: MetaExtrasMatch | null; prefix: MetaExtrasMatch | null } {
	let prefix: MetaExtrasMatch | null = null;
	for (const member of members ?? []) {
		if (!member.tmdbId || member.tmdbId <= 0) {
			continue;
		}
		const candidate = normalizePersonName(member.name);
		if (!candidate) {
			continue;
		}
		const hit: MetaExtrasMatch = {
			name: member.name.trim(),
			tmdbId: member.tmdbId,
			photo: member.photo ?? null,
			knownFor,
		};
		if (candidate === target) {
			return { exact: hit, prefix: null };
		}
		if (
			!prefix &&
			target.length >= 3 &&
			targetWords.every((word) => candidate.split(" ").includes(word))
		) {
			prefix = hit;
		}
	}
	return { exact: null, prefix };
}

/**
 * Find a person's TMDB ID and portrait inside an addon's `app_extras`
 * (cast / directors / writers) — used to bypass Cinemeta via AIOMetadata.
 */
export function matchPersonInMetaExtras(
	meta: Pick<Meta, "app_extras"> | null | undefined,
	queryName: string,
): MetaExtrasMatch | null {
	const target = normalizePersonName(queryName);
	if (!(target && meta?.app_extras)) {
		return null;
	}
	const groups: Array<[MetaCastMember[] | undefined, string]> = [
		[meta.app_extras.cast, "Acting"],
		[meta.app_extras.directors, "Directing"],
		[meta.app_extras.writers, "Writing"],
	];
	const targetWords = target.split(" ").filter(Boolean);
	let prefixMatch: MetaExtrasMatch | null = null;

	for (const [members, knownFor] of groups) {
		const { exact, prefix } = matchMemberGroup(
			members,
			knownFor,
			target,
			targetWords,
		);
		if (exact) {
			return exact;
		}
		prefixMatch ??= prefix;
	}
	return prefixMatch;
}

/** Merge `app_extras.cast` (with `photo` / `character` / `tmdbId`) and flat `cast` names. */
export function castMembersFromMeta(
	meta: Pick<Meta, "cast" | "app_extras"> | null | undefined,
): MetaCastMember[] {
	if (!meta) {
		return [];
	}
	const extras = meta.app_extras?.cast ?? [];
	const seen = new Set<string>();
	const out: MetaCastMember[] = [];
	for (const member of extras) {
		const key = member.name.trim().toLowerCase();
		if (key && !seen.has(key)) {
			seen.add(key);
			out.push(member);
		}
	}
	for (const name of meta.cast ?? []) {
		const trimmed = name.trim();
		const key = trimmed.toLowerCase();
		if (key && !seen.has(key)) {
			seen.add(key);
			out.push({ name: trimmed });
		}
	}
	return out;
}

export function shouldPreferCrewCredits(
	knownForDepartment: string | null | undefined,
): boolean {
	const department = knownForDepartment?.trim().toLowerCase() ?? "";
	if (!department) {
		return false;
	}
	return department !== "acting" && department !== "actors";
}

function parseIsoDateParts(
	value: string | null | undefined,
): { year: number; month: number; day: number } | null {
	if (!value) {
		return null;
	}
	const match = /^(\d{4})(?:-(\d{2})-(\d{2}))?/.exec(value.trim());
	if (!match) {
		return null;
	}
	return {
		year: Number(match[1]),
		month: match[2] ? Number(match[2]) : 1,
		day: match[3] ? Number(match[3]) : 1,
	};
}

export function personAge(
	birthday: string | null | undefined,
	deathday: string | null | undefined,
	now = new Date(),
): number | null {
	const birth = parseIsoDateParts(birthday);
	if (!birth) {
		return null;
	}
	const death = parseIsoDateParts(deathday);
	const end = death ?? {
		year: now.getFullYear(),
		month: now.getMonth() + 1,
		day: now.getDate(),
	};
	let age = end.year - birth.year;
	if (
		end.month < birth.month ||
		(end.month === birth.month && end.day < birth.day)
	) {
		age -= 1;
	}
	return age >= 0 && age < 130 ? age : null;
}

function parsePrefixedNumericId(
	explicit: string | undefined,
	metaId: string,
	prefix: string,
): number | null {
	const pattern = new RegExp(`^${prefix}:(\\d+)$`, "i");
	const raw = explicit ?? pattern.exec(metaId)?.[1] ?? null;
	return raw && /^\d+$/.test(raw) ? Number(raw) : null;
}

export function mapAddonPersonMeta(
	meta: Meta,
	fallbackName?: string | null,
): PersonDetail {
	const tmdbId = parsePrefixedNumericId(meta.ids?.tmdb, meta.id, "tmdb");
	const tvdbId = parsePrefixedNumericId(meta.ids?.tvdb, meta.id, "tvdb");
	const credits = (meta.credits ?? [])
		.map((credit) =>
			normalizeAddonCredit(
				credit as MetaPreview & { year?: string | number; released?: string },
			),
		)
		.filter((credit): credit is MetaPreview => credit !== null);

	const id = tmdbId ? `tmdb:${tmdbId}` : tvdbId ? `tvdb:${tvdbId}` : meta.id;
	return {
		id,
		tmdbId,
		...(tvdbId ? { tvdbId } : {}),
		imdbId: meta.ids?.imdb ?? null,
		name: meta.name?.trim() || fallbackName?.trim() || "Unknown",
		biography: meta.description?.trim() || null,
		birthday: meta.birthday?.trim() || null,
		deathday: meta.deathday?.trim() || null,
		placeOfBirth: meta.birthPlace?.trim() || null,
		profilePhoto: httpUrlOrNull(meta.poster),
		knownFor: meta.knownFor?.trim() || null,
		movieCredits: dedupeAndSortCredits(
			credits.filter((credit) => credit.type === "movie"),
		),
		tvCredits: dedupeAndSortCredits(
			credits.filter((credit) => credit.type === "series"),
		),
	};
}

export function mapTmdbPersonDetail(
	person: TmdbPersonResponse,
	credits: TmdbPersonCreditsResponse | null,
	_options: { preferCrew?: boolean } = {},
): PersonDetail {
	const cast = credits?.cast ?? [];
	const crew = credits?.crew ?? [];

	return {
		id: `tmdb:${person.id}`,
		tmdbId: person.id,
		imdbId: person.imdb_id?.trim() || null,
		name: person.name?.trim() || "Unknown",
		biography: person.biography?.trim() || null,
		birthday: person.birthday?.trim() || null,
		deathday: person.deathday?.trim() || null,
		placeOfBirth: person.place_of_birth?.trim() || null,
		profilePhoto: tmdbImageUrl(person.profile_path, "w500"),
		knownFor: person.known_for_department?.trim() || null,
		movieCredits: mergeTmdbCredits(cast, crew, "movie"),
		tvCredits: mergeTmdbCredits(cast, crew, "tv"),
	};
}

export function mergePersonDetails(
	addonDetail: PersonDetail | null,
	tmdbDetail: PersonDetail | null,
	_options: { preferCrew?: boolean } = {},
): PersonDetail | null {
	if (!addonDetail) {
		return tmdbDetail;
	}
	if (!tmdbDetail) {
		return addonDetail;
	}
	const movieCredits = mergeCreditLists(
		addonDetail.movieCredits,
		tmdbDetail.movieCredits,
	);
	const tvCredits = mergeCreditLists(
		addonDetail.tvCredits,
		tmdbDetail.tvCredits,
	);

	return {
		id: addonDetail.tmdbId
			? `tmdb:${addonDetail.tmdbId}`
			: tmdbDetail.id || addonDetail.id,
		tmdbId: addonDetail.tmdbId ?? tmdbDetail.tmdbId,
		imdbId: addonDetail.imdbId ?? tmdbDetail.imdbId,
		name: tmdbDetail.name !== "Unknown" ? tmdbDetail.name : addonDetail.name,
		biography: addonDetail.biography ?? tmdbDetail.biography,
		birthday: addonDetail.birthday ?? tmdbDetail.birthday,
		deathday: tmdbDetail.deathday ?? tmdbDetail.deathday,
		placeOfBirth: addonDetail.placeOfBirth ?? tmdbDetail.placeOfBirth,
		profilePhoto: addonDetail.profilePhoto ?? tmdbDetail.profilePhoto,
		knownFor: tmdbDetail.knownFor ?? addonDetail.knownFor,
		movieCredits,
		tvCredits,
	};
}

function formatKnownFor(entry: TmdbPersonSearchResult): string | null {
	const titles = (entry.known_for ?? [])
		.map((item) => (item.title ?? item.name ?? "").trim())
		.filter(Boolean)
		.slice(0, 2);
	const dept = entry.known_for_department?.trim() || null;
	if (dept && titles.length > 0) {
		return `${dept} · ${titles.join(", ")}`;
	}
	return dept ?? (titles.join(", ") || null);
}

export function mapTmdbPersonSearch(
	data: TmdbPersonSearchResponse | null | undefined,
): PersonSummary[] {
	const results = data?.results ?? [];
	const seen = new Set<number>();
	const out: PersonSummary[] = [];
	for (const entry of results) {
		const name = entry?.name?.trim();
		if (!entry?.id || seen.has(entry.id) || !name) {
			continue;
		}
		seen.add(entry.id);
		out.push({
			id: `tmdb:${entry.id}`,
			tmdbId: entry.id,
			name,
			photo: tmdbImageUrl(entry.profile_path, "w500"),
			knownFor: formatKnownFor(entry),
		});
		if (out.length >= 8) {
			break;
		}
	}
	return out;
}

export function parseWikidataSearchIds(data: unknown): string[] {
	if (!data || typeof data !== "object") {
		return [];
	}
	const search = (data as { search?: unknown }).search;
	if (!Array.isArray(search)) {
		return [];
	}
	return search
		.map((entry) =>
			entry && typeof entry === "object"
				? (entry as { id?: unknown }).id
				: undefined,
		)
		.filter((id): id is string => typeof id === "string" && /^Q\d+$/.test(id))
		.slice(0, 5);
}

interface WikidataClaim {
	mainsnak?: {
		datavalue?: {
			value?: unknown;
		};
	};
}

interface WikidataEntity {
	labels?: {
		en?: { value?: string };
		mul?: { value?: string };
	};
	descriptions?: { en?: { value?: string } };
	claims?: Record<string, WikidataClaim[]>;
}

function parseWikidataEntity(
	entity: WikidataEntity | undefined,
	seenTmdb: Set<number>,
): PersonSummary | null {
	if (!entity) {
		return null;
	}
	const rawTmdb = entity.claims?.P4985?.[0]?.mainsnak?.datavalue?.value;
	if (typeof rawTmdb !== "string" || !/^\d+$/.test(rawTmdb.trim())) {
		return null;
	}
	const tmdbId = Number(rawTmdb.trim());
	if (!Number.isInteger(tmdbId) || tmdbId <= 0 || seenTmdb.has(tmdbId)) {
		return null;
	}
	const name =
		entity.labels?.en?.value?.trim() || entity.labels?.mul?.value?.trim();
	if (!name) {
		return null;
	}
	seenTmdb.add(tmdbId);
	return {
		id: `tmdb:${tmdbId}`,
		tmdbId,
		name,
		photo: null,
		knownFor: entity.descriptions?.en?.value?.trim() || null,
	};
}

export function parseWikidataPersonEntities(
	data: unknown,
	orderedIds: string[],
): PersonSummary[] {
	if (!data || typeof data !== "object") {
		return [];
	}
	const entities = (data as { entities?: Record<string, WikidataEntity> })
		.entities;
	if (!entities) {
		return [];
	}

	const out: PersonSummary[] = [];
	const seenTmdb = new Set<number>();
	for (const eid of orderedIds) {
		const hit = parseWikidataEntity(entities[eid], seenTmdb);
		if (hit) {
			out.push(hit);
		}
	}
	return out;
}
