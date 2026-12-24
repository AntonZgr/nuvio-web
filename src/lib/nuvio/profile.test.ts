import { describe, expect, it } from "vitest";
import { safeAvatarUrl, toProfileView } from "./profile.ts";
import type { AvatarCatalogEntry, Profile } from "./types.ts";

function baseProfile(over: Partial<Profile> = {}): Profile {
	return {
		id: "p1",
		user_id: "u1",
		profile_index: 1,
		name: "Main",
		avatar_color_hex: "#1E88E5",
		uses_primary_addons: false,
		avatar_id: null,
		avatar_url: null,
		pin_enabled: false,
		pin_locked_until: null,
		created_at: "2026-01-01T00:00:00.000Z",
		updated_at: "2026-01-01T00:00:00.000Z",
		...over,
	};
}

describe("safeAvatarUrl", () => {
	it("accepts http(s) URLs and rejects relative paths by default", () => {
		expect(
			safeAvatarUrl(
				"https://api.nuvio.tv/storage/v1/object/public/avatars/sun.svg",
			),
		).toBe("https://api.nuvio.tv/storage/v1/object/public/avatars/sun.svg");
		expect(safeAvatarUrl("/api/nuvio/storage/sun.svg")).toBeNull();
		expect(safeAvatarUrl("javascript:alert(1)")).toBeNull();
	});

	it("accepts safe same-origin paths only when enabled and rejects protocol-relative bypasses", () => {
		expect(
			safeAvatarUrl(
				"/api/nuvio/storage/v1/object/public/avatars/built-in/builtin_sun.svg",
				true,
			),
		).toBe(
			"/api/nuvio/storage/v1/object/public/avatars/built-in/builtin_sun.svg",
		);
		expect(safeAvatarUrl("//evil.example/a.svg", true)).toBeNull();
		expect(safeAvatarUrl("/\\evil.example/a.svg", true)).toBeNull();
	});
});

describe("toProfileView", () => {
	const catalog = new Map<string, AvatarCatalogEntry>([
		[
			"builtin_sun",
			{
				id: "builtin_sun",
				display_name: "Sun",
				storage_path: "built-in/builtin_sun.svg",
				category: "shape",
				sort_order: 0,
				is_active: true,
				bg_color: "#FFB74D",
				created_at: "2026-01-01T00:00:00.000Z",
			},
		],
	]);

	it("keeps same-origin built-in avatar catalog paths while still requiring http(s) on custom avatar_url", () => {
		expect(
			toProfileView(
				baseProfile({ avatar_id: "builtin_sun" }),
				catalog,
				(path) => `/api/nuvio/storage/v1/object/public/avatars/${path}`,
			).avatarImageUrl,
		).toBe(
			"/api/nuvio/storage/v1/object/public/avatars/built-in/builtin_sun.svg",
		);

		expect(
			toProfileView(
				baseProfile({ avatar_url: "/api/nuvio/not-allowed-relative" }),
				catalog,
				(path) => `/api/nuvio/storage/v1/object/public/avatars/${path}`,
			).avatarImageUrl,
		).toBeNull();
	});
});
