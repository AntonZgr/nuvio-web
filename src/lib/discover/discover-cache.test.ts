import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/env", () => ({ browser: true }));

import {
	forgetDiscoverCaches,
	readDiscoverCache,
	writeDiscoverBrowseCache,
	writeDiscoverCatalogsCache,
	writeDiscoverPageCache,
} from "./discover-cache.js";

function memoryStorage() {
	const store = new Map<string, string>();
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, value);
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
		clear: () => store.clear(),
		key: (index: number) => [...store.keys()][index] ?? null,
		get length() {
			return store.size;
		},
	};
}

describe("discover-cache", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", memoryStorage());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("stores catalogs, bounded pages, and browse rows per owner", () => {
		writeDiscoverCatalogsCache("u1:1", [
			{
				addonId: "a1",
				addonName: "Cinemeta",
				type: "movie",
				id: "top",
				name: "Popular",
				genres: ["Action"],
				extraSupported: ["genre"],
			},
		]);
		writeDiscoverPageCache("u1:1", "a1|movie|top|", {
			firstPageMetas: [{ id: "tt1", type: "movie", name: "One" }],
			more: [{ id: "tt2", type: "movie", name: "Two" }],
			exhausted: false,
		});
		writeDiscoverBrowseCache("u1:1", [
			{
				addonId: "a1",
				addonName: "Cinemeta",
				type: "movie",
				id: "top",
				title: "Popular",
				metas: [{ id: "tt1", type: "movie", name: "One" }],
			},
		]);

		const hit = readDiscoverCache("u1:1");
		expect(hit?.catalogs).toHaveLength(1);
		expect(hit?.pages?.["a1|movie|top|"]?.more).toHaveLength(1);
		expect(hit?.browse).toHaveLength(1);
		expect(readDiscoverCache("u2:1")).toBeNull();
	});

	it("evicts oldest page entries past cap and wipes all on sign-out", () => {
		for (let i = 0; i < 10; i++) {
			writeDiscoverPageCache("u1:1", `k${i}|`, {
				firstPageMetas: [{ id: `tt${i}`, type: "movie", name: `M${i}` }],
				more: [],
				exhausted: true,
			});
		}
		const cached = readDiscoverCache("u1:1");
		expect(Object.keys(cached?.pages ?? {})).toHaveLength(8);
		expect(cached?.pages?.["k0|"]).toBeUndefined();
		expect(cached?.pages?.["k9|"]).toBeDefined();

		forgetDiscoverCaches();
		expect(readDiscoverCache("u1:1")).toBeNull();
	});
});
