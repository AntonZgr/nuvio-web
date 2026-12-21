import type { MetaCollection, MetaCollectionSource } from "./types.ts";

function normalizeCollectionSource(
	entry: unknown,
): MetaCollectionSource | null {
	if (!entry || typeof entry !== "object") {
		return null;
	}
	const item = entry as {
		type?: unknown;
		catalogId?: unknown;
		name?: unknown;
	};
	const type = typeof item.type === "string" ? item.type.trim() : "";
	const catalogId =
		typeof item.catalogId === "string" ? item.catalogId.trim() : "";
	if (!(type && catalogId)) {
		return null;
	}
	const name =
		typeof item.name === "string" && item.name.trim()
			? item.name.trim()
			: undefined;
	return { type, catalogId, ...(name ? { name } : {}) };
}

/** Validate and deduplicate addon `meta.collection.sources` pointers. */
export function normalizeCollection(raw: unknown): MetaCollection | undefined {
	if (!raw || typeof raw !== "object") {
		return undefined;
	}
	const sourcesRaw = (raw as { sources?: unknown }).sources;
	if (!Array.isArray(sourcesRaw)) {
		return undefined;
	}
	const seen = new Set<string>();
	const sources: MetaCollectionSource[] = [];
	for (const entry of sourcesRaw) {
		const source = normalizeCollectionSource(entry);
		if (!source) {
			continue;
		}
		const key = `${source.type}:${source.catalogId}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		sources.push(source);
	}
	return sources.length > 0 ? { sources } : undefined;
}
