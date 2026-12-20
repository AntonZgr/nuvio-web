import { invalid, redirect } from "@sveltejs/kit";
import * as v from "valibot";
import { invalidateRegistry } from "#lib/addons/server.js";
import { safeRedirectPath } from "#lib/core/url.js";
import { profileName } from "#lib/forms/schemas.js";
import { m } from "#lib/i18n/index.js";
import type { Profile, ProfileInput } from "#lib/nuvio/index.js";
import { forgetProfiles } from "#lib/nuvio/profiles-data.js";
import { CACHE, SESSION } from "#lib/services/index.js";
import { USER_DATA_STORE } from "#lib/userdata/tokens.js";
import { resolve } from "$app/paths";
import { form, getRequestEvent } from "$app/server";

const MAX_PROFILES = 6;

const redirectTo = v.optional(v.string(), "");
const profilePin = v.optional(v.string(), "");
const pinCode = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^\d{4}$/, () => m.profiles_pin_format()),
);

// The picker's "remember" switch: "1" or "", and remembered when the field is absent.
const rememberChoice = v.pipe(
	v.optional(v.string(), "1"),
	v.transform((value) => value === "1"),
);

/** Only allow same-origin path redirects; anything else → the app root. */
function safeTarget(value: string | undefined): string {
	return safeRedirectPath(value, resolve("/(protected)/(app)"));
}

const profileIndex = v.pipe(
	v.string(),
	v.transform(Number),
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(MAX_PROFILES),
);

/** After a write, so the layout's cached list shows it on the next load. */
async function forgetCachedProfiles(locals: App.Locals): Promise<void> {
	if (locals.session) {
		await forgetProfiles(locals.services.get(CACHE), locals.session.accountKey);
	}
}

function toInput(profile: Profile): ProfileInput {
	return {
		profile_index: profile.profile_index,
		name: profile.name,
		avatar_color_hex: profile.avatar_color_hex,
		uses_primary_addons: profile.uses_primary_addons,
		avatar_id: profile.avatar_id,
		avatar_url: profile.avatar_url,
	};
}

async function verifyProfilePinOrFail(
	locals: App.Locals,
	profileId: number,
	pin: string | undefined,
): Promise<string | null> {
	const trimmed = (pin ?? "").trim();
	if (!trimmed) {
		return m.profiles_pin_required();
	}
	try {
		const result = await locals.nuvio.profiles.verifyPin(profileId, trimmed);
		if (result.retryAfterSeconds > 0) {
			return m.profiles_pin_locked_retry({
				seconds: String(result.retryAfterSeconds),
			});
		}
		if (!result.unlocked) {
			return m.profiles_pin_invalid();
		}
		return null;
	} catch {
		return m.profiles_pin_verify_failed();
	}
}

export const selectProfile = form(
	v.object({
		profileId: profileIndex,
		redirectTo,
		remember: rememberChoice,
		pin: profilePin,
	}),
	async ({ profileId, redirectTo: target, remember, pin }, issue) => {
		const { locals } = getRequestEvent();
		const profiles = await locals.nuvio.profiles.list();
		const picked = profiles.find(
			(profile) => profile.profile_index === profileId,
		);
		if (!picked) {
			redirect(303, resolve("profiles"));
		}
		if (picked.pin_enabled) {
			const errorMessage = await verifyProfilePinOrFail(locals, profileId, pin);
			if (errorMessage) {
				invalid(issue.pin(errorMessage));
			}
			locals.services.get(SESSION).writeProfileId(profileId, false, true);
			redirect(303, safeTarget(target));
		}
		locals.services.get(SESSION).writeProfileId(profileId, remember);
		redirect(303, safeTarget(target));
	},
);

export const createProfile = form(
	v.object({
		name: profileName,
		avatarId: v.optional(v.string()),
		colorHex: v.fallback(
			v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/)),
			"#2563EB",
		),
		redirectTo,
		remember: rememberChoice,
	}),
	async ({ name, avatarId, colorHex, redirectTo: target, remember }, issue) => {
		const { locals } = getRequestEvent();
		const existing = await locals.nuvio.profiles.list();
		if (existing.length >= MAX_PROFILES) {
			invalid(issue.name(m.profiles_error_limit()));
		}

		const used = new Set(existing.map((profile) => profile.profile_index));
		let nextIndex = 1;
		while (used.has(nextIndex)) {
			nextIndex += 1;
		}

		await locals.nuvio.profiles.replace({
			p_client_max_profiles: MAX_PROFILES,
			p_profiles: [
				...existing.map(toInput),
				{
					profile_index: nextIndex,
					name,
					avatar_color_hex: colorHex,
					avatar_id: avatarId || null,
				},
			],
		});
		await forgetCachedProfiles(locals);
		locals.services.get(SESSION).writeProfileId(nextIndex, remember);
		redirect(303, safeTarget(target));
	},
);

export const updateProfile = form(
	v.object({
		profileId: profileIndex,
		name: profileName,
		colorHex: v.fallback(
			v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/)),
			"#2563EB",
		),
		avatarId: v.optional(v.string()),
		usesPrimaryAddons: v.optional(v.string()),
		pin: profilePin,
	}),
	async (
		{ profileId, name, colorHex, avatarId, usesPrimaryAddons, pin },
		issue,
	) => {
		const { locals } = getRequestEvent();
		const existing = await locals.nuvio.profiles.list();
		const target = existing.find(
			(profile) => profile.profile_index === profileId,
		);
		if (!target) {
			invalid(issue.name(m.profiles_error_gone()));
		}
		if (
			target.pin_enabled &&
			!(locals.pinVerified && locals.profileId === profileId)
		) {
			const errorMessage = await verifyProfilePinOrFail(locals, profileId, pin);
			if (errorMessage) {
				invalid(issue.pin(errorMessage));
			}
		}

		const nextUsesPrimary =
			usesPrimaryAddons === undefined
				? target.uses_primary_addons
				: usesPrimaryAddons === "1";

		await locals.nuvio.profiles.replace({
			p_client_max_profiles: MAX_PROFILES,
			p_profiles: existing.map((profile) => {
				if (profile.profile_index !== profileId) {
					return toInput(profile);
				}
				return {
					...toInput(profile),
					name,
					avatar_color_hex: colorHex,
					avatar_id: avatarId ? avatarId : profile.avatar_id,
					uses_primary_addons: nextUsesPrimary,
				};
			}),
		});
		await forgetCachedProfiles(locals);
		if (nextUsesPrimary !== target.uses_primary_addons) {
			invalidateRegistry();
		}
		redirect(303, resolve("profiles"));
	},
);

function mapManagePinError(res: {
	ok: boolean;
	reason?: "invalid_pin" | "locked" | "unsupported" | "rejected";
	retryAfterSeconds: number;
	message?: string;
}): string | null {
	if (res.ok) {
		return null;
	}
	if (res.reason === "locked") {
		return m.profiles_pin_locked_retry({
			seconds: String(Math.max(1, res.retryAfterSeconds)),
		});
	}
	if (res.reason === "unsupported") {
		return m.profiles_pin_manage_unsupported();
	}
	if (res.reason === "rejected") {
		return res.message?.trim() || m.profiles_pin_manage_failed();
	}
	return m.profiles_pin_invalid();
}

export const setProfilePin = form(
	v.object({
		profileId: profileIndex,
		currentPin: profilePin,
		newPin: pinCode,
		confirmPin: profilePin,
	}),
	async ({ profileId, currentPin, newPin, confirmPin }, issue) => {
		if (newPin !== confirmPin.trim()) {
			invalid(issue.confirmPin(m.profiles_pin_mismatch()));
		}
		const { locals } = getRequestEvent();
		const existing = await locals.nuvio.profiles.list();
		const target = existing.find(
			(profile) => profile.profile_index === profileId,
		);
		if (!target) {
			invalid(issue.newPin(m.profiles_error_gone()));
		}
		const trimmedCurrent = currentPin.trim();
		if (target.pin_enabled && !trimmedCurrent) {
			invalid(issue.currentPin(m.profiles_pin_current_required()));
		}
		let result: Awaited<ReturnType<typeof locals.nuvio.profiles.setPin>>;
		try {
			result = await locals.nuvio.profiles.setPin(
				profileId,
				newPin,
				target.pin_enabled ? trimmedCurrent : null,
			);
		} catch {
			invalid(issue.newPin(m.profiles_pin_manage_failed()));
		}
		const message = mapManagePinError(result);
		if (message) {
			if (
				!target.pin_enabled ||
				result.reason === "unsupported" ||
				result.reason === "rejected"
			) {
				invalid(issue.newPin(message));
			}
			invalid(issue.currentPin(message));
		}
		await forgetCachedProfiles(locals);
		if (locals.profileId === profileId) {
			locals.services.get(SESSION).writeProfileId(profileId, false, true);
		}
		redirect(303, resolve("profiles"));
	},
);

export const clearProfilePin = form(
	v.object({
		profileId: profileIndex,
		currentPin: profilePin,
	}),
	async ({ profileId, currentPin }, issue) => {
		const { locals } = getRequestEvent();
		const existing = await locals.nuvio.profiles.list();
		const target = existing.find(
			(profile) => profile.profile_index === profileId,
		);
		if (!target) {
			redirect(303, resolve("profiles"));
		}
		const trimmedCurrent = currentPin.trim();
		if (target.pin_enabled && !trimmedCurrent) {
			invalid(issue.currentPin(m.profiles_pin_current_required()));
		}
		let result: Awaited<ReturnType<typeof locals.nuvio.profiles.clearPin>>;
		try {
			result = await locals.nuvio.profiles.clearPin(
				profileId,
				target.pin_enabled ? trimmedCurrent : null,
			);
		} catch {
			invalid(issue.currentPin(m.profiles_pin_manage_failed()));
		}
		const message = mapManagePinError(result);
		if (message) {
			invalid(issue.currentPin(message));
		}
		await forgetCachedProfiles(locals);
		if (locals.profileId === profileId) {
			locals.services.get(SESSION).writeProfileId(profileId, false, false);
		}
		redirect(303, resolve("profiles"));
	},
);

export const deleteProfile = form(
	v.object({ profileId: profileIndex }),
	async ({ profileId }, issue) => {
		if (profileId === 1) {
			invalid(issue.profileId(m.profiles_error_primary()));
		}
		const { locals } = getRequestEvent();
		const existing = await locals.nuvio.profiles.list();
		const target = existing.find(
			(profile) => profile.profile_index === profileId,
		);
		if (!target) {
			redirect(303, resolve("profiles"));
		}
		if (target.pin_enabled) {
			invalid(issue.profileId(m.profiles_error_locked()));
		}
		if (existing.length <= 1) {
			invalid(issue.profileId(m.profiles_error_last()));
		}

		await locals.nuvio.profiles.deleteData(profileId);
		const accountKey = locals.session?.accountKey;
		if (accountKey !== undefined) {
			locals.services.get(USER_DATA_STORE).clearProfile(accountKey, profileId);
		}
		await locals.nuvio.profiles.replace({
			p_client_max_profiles: MAX_PROFILES,
			p_profiles: existing
				.filter((profile) => profile.profile_index !== profileId)
				.map(toInput),
		});

		await forgetCachedProfiles(locals);
		const session = locals.services.get(SESSION);
		if (session.readProfileId() === profileId) {
			session.clearProfileId();
		}

		redirect(303, resolve("profiles"));
	},
);
