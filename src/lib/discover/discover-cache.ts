import type { HomeRow } from "#lib/addons/catalog-queries.js";
import type { MetaPreview } from "#lib/addons/types.js";
import { browser } from "$app/env";

const KEY_PREFIX = "nuvio:discover";
const MAX_CACHED_PAGES = 8;
const MAX_CACHED_ITEMS = 120;

export interface CachedDiscoverCatalog {
	addonId: string;
	addonName: string;
	type: string;
	id: string;
	name: string;
	genres: string[];
	extraSupported: string[];
}

export interface CachedDiscoverPage {
	firstPageMetas: MetaPreview[];
	more: MetaPreview[];
	exhausted: boolean;
}

export interface CachedDiscoverData {
	catalogs?: CachedDiscoverCatalog[];
	pages?: Record<string, CachedDiscoverPage>;
	pageOrder?: string[];
	browse?: HomeRow[];
}

function isValidCatalog(entry: unknown): entry is CachedDiscoverCatalog {
	return (
		typeof entry === "object" &&
		entry !== null &&
		typeof (entry as CachedDiscoverCatalog).addonId === "string" &&
		typeof (entry as CachedDiscoverCatalog).type === "string" &&
		typeof (entry as CachedDiscoverCatalog).id === "string"
	);
}

function isValidPage(entry: unknown): entry is CachedDiscoverPage {
	return (
		typeof entry === "object" &&
		entry !== null &&
		Array.isArray((entry as CachedDiscoverPage).firstPageMetas) &&
		Array.isArray((entry as CachedDiscoverPage).more) &&
		typeof (entry as CachedDiscoverPage).exhausted === "boolean"
	);
}

function parseCachedPages(
	raw: unknown,
): Record<string, CachedDiscoverPage> | undefined {
	if (typeof raw !== "object" || raw === null) {
		return undefined;
	}
	const pages: Record<string, CachedDiscoverPage> = {};
	for (const [key, page] of Object.entries(raw)) {
		if (isValidPage(page)) {
			pages[key] = page;
		}
	}
	return pages;
}

/**
 * Reads cached `/discover` catalogs, recently loaded catalog pages, and
 * `/search` browse rows for the current profile owner (`<userId>:<profileId>`).
 */
export function readDiscoverCache(owner: string): CachedDiscoverData | null {
	if (!browser) {
		return null;
	}
	try {
		const raw = JSON.parse(
			localStorage.getItem(`${KEY_PREFIX}:${owner}`) ?? "null",
		);
		if (typeof raw !== "object" || raw === null) {
			return null;
		}
		return {
			catalogs:
				Array.isArray(raw.catalogs) && raw.catalogs.every(isValidCatalog)
					? raw.catalogs
					: undefined,
			browse: Array.isArray(raw.browse) ? raw.browse : undefined,
			pages: parseCachedPages(raw.pages),
			pageOrder: Array.isArray(raw.pageOrder)
				? raw.pageOrder.filter(
						(k: unknown): k is string => typeof k === "string",
					)
				: undefined,
		};
	} catch {
		return null;
	}
}

function writeRawDiscoverCache(owner: string, data: CachedDiscoverData): void {
	if (!browser) {
		return;
	}
	try {
		localStorage.setItem(`${KEY_PREFIX}:${owner}`, JSON.stringify(data));
	} catch {
		// no-op : storage unavailable or full
	}
}

/** Persist the owner's `/discover` catalog list without disturbing saved pages. */
export function writeDiscoverCatalogsCache(
	owner: string,
	catalogs: CachedDiscoverCatalog[],
): void {
	const existing = readDiscoverCache(owner) ?? {};
	writeRawDiscoverCache(owner, { ...existing, catalogs });
}

/**
 * Persist a `/discover` catalog/genre slice (`firstPageMetas` + `more`) while
 * bounding both stored entry count and item count.
 */
export function writeDiscoverPageCache(
	owner: string,
	filterKey: string,
	page: CachedDiscoverPage,
): void {
	const existing = readDiscoverCache(owner) ?? {};
	const pages = { ...(existing.pages ?? {}) };
	const firstPageMetas = page.firstPageMetas.slice(0, MAX_CACHED_ITEMS);
	const remainingBudget = Math.max(0, MAX_CACHED_ITEMS - firstPageMetas.length);
	const more = page.more.slice(0, remainingBudget);

	pages[filterKey] = {
		firstPageMetas,
		more,
		exhausted: page.exhausted,
	};

	const nextOrder = [
		...(existing.pageOrder ?? []).filter((key) => key !== filterKey),
		filterKey,
	];
	while (nextOrder.length > MAX_CACHED_PAGES) {
		const evicted = nextOrder.shift();
		if (evicted) {
			delete pages[evicted];
		}
	}

	writeRawDiscoverCache(owner, {
		...existing,
		pages,
		pageOrder: nextOrder,
	});
}

/** Persist the empty-query `/search` Discover rows for the owner. */
export function writeDiscoverBrowseCache(
	owner: string,
	browse: HomeRow[],
): void {
	const existing = readDiscoverCache(owner) ?? {};
	writeRawDiscoverCache(owner, { ...existing, browse });
}

/** Drop every device-local discovery cache across accounts on sign-out. */
export function forgetDiscoverCaches(): void {
	if (!browser) {
		return;
	}
	try {
		const keys: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key?.startsWith(`${KEY_PREFIX}:`)) {
				keys.push(key);
			}
		}
		for (const key of keys) {
			localStorage.removeItem(key);
		}
	} catch {
		// no-op : storage unavailable
	}
}
