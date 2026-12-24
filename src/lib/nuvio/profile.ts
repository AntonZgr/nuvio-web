import { httpUrlOrNull, safeRedirectPath } from "#lib/core/url.js";
import type { AvatarCatalogEntry, Profile } from "./types.ts";

export interface ProfileView extends Profile {
	/** Resolved avatar image, or null when the profile falls back to a colour tile. */
	avatarImageUrl: string | null;
}

/**
 * Allows `http(s)` URLs and, when explicitly enabled for the built-in backend,
 * verified same-origin `/...` paths for catalog assets.
 */
export function safeAvatarUrl(
	value: string | null | undefined,
	allowSameOriginPath = false,
): string | null {
	if (allowSameOriginPath && value?.startsWith("/")) {
		return safeRedirectPath(value, "") || null;
	}
	return httpUrlOrNull(value);
}

export function toProfileView(
	profile: Profile,
	catalog: Map<string, AvatarCatalogEntry>,
	resolveUrl: (storagePath: string) => string,
): ProfileView {
	const entry = profile.avatar_id ? catalog.get(profile.avatar_id) : undefined;
	// A custom backend picks `avatar_url`, so only an http(s) URL reaches an `src`.
	return {
		...profile,
		avatarImageUrl: profile.avatar_url
			? httpUrlOrNull(profile.avatar_url)
			: safeAvatarUrl(entry ? resolveUrl(entry.storage_path) : null, true),
	};
}

const COLOR_PATTERN = /^#[0-9a-f]{3,8}$/i;

/** A catalog colour, only when it is a plain hex colour: it goes into a `style`. */
export function safeColor(value: string | null | undefined): string | null {
	return value && COLOR_PATTERN.test(value) ? value : null;
}

export function profileInitial(name: string): string {
	return name.trim().charAt(0).toUpperCase() || "?";
}
