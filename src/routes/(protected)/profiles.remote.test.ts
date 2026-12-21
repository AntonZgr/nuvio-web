import { beforeEach, describe, expect, it, vi } from "vitest";

// --- harness ----------------------------------------------------------------
// `form(schema, fn)` → the bare handler; `redirect` / `invalid` throw tagged
// objects the tests can assert on; `issue.<field>(msg)` echoes back the message.

class Redirect {
	constructor(
		public status: number,
		public location: string,
	) {}
}
class Invalid {
	constructor(public payload: unknown) {}
}

vi.mock("@sveltejs/kit", () => ({
	redirect: (status: number, location: string) => {
		throw new Redirect(status, location);
	},
	invalid: (payload: unknown) => {
		throw new Invalid(payload);
	},
}));

vi.mock("$app/paths", () => ({ resolve: (p: string) => p }));

const { session, profiles, event } = vi.hoisted(() => {
	const session = {
		writeProfileId: vi.fn(),
		readProfileId: vi.fn<() => number | null>(() => null),
		clearProfileId: vi.fn(),
	};
	const profiles = {
		list: vi.fn(),
		replace: vi.fn(),
		deleteData: vi.fn(),
		verifyPin: vi.fn(),
		setPin: vi.fn(),
		clearPin: vi.fn(),
	};
	return {
		session,
		profiles,
		event: {
			cookies: {},
			locals: {
				nuvio: { profiles },
				profileId: null as number | null,
				pinVerified: false,
			} as Record<string, unknown>,
		},
	};
});

vi.mock("$app/server", () => ({
	form: (schemaOrFn: unknown, fn?: unknown) => fn ?? schemaOrFn,
	getRequestEvent: () => event,
}));

const issue = new Proxy(
	{},
	{ get: (_t, field: string) => (msg: string) => ({ field, msg }) },
) as Record<string, (msg: string) => unknown>;

import { MemoryCache } from "#lib/services/cache.service.js";
import { CACHE, Container, SESSION } from "#lib/services/index.js";
import { USER_DATA_STORE } from "#lib/userdata/tokens.js";
import * as profileForms from "./profiles.remote.js";

// The handlers resolve SessionService off the request scope, so the fake goes
// in through a real container rather than a module mock.
const userData = { clearProfile: vi.fn() };
const cache = new MemoryCache();
event.locals.services = new Container("test")
	.provide(SESSION, session as never)
	.provide(CACHE, cache)
	.provide(USER_DATA_STORE, userData as never);

// `form(...)` results aren't callable in their public type; drive the handler.
type FormHandler = (
	data: Record<string, unknown>,
	issue: Record<string, (msg: string) => unknown>,
) => Promise<unknown>;
const selectProfile = profileForms.selectProfile as unknown as FormHandler;
const createProfile = profileForms.createProfile as unknown as FormHandler;
const updateProfile = profileForms.updateProfile as unknown as FormHandler;
const deleteProfile = profileForms.deleteProfile as unknown as FormHandler;
const setProfilePin = profileForms.setProfilePin as unknown as FormHandler;
const clearProfilePin = profileForms.clearProfilePin as unknown as FormHandler;

function profile(index: number, over: Record<string, unknown> = {}) {
	return {
		profile_index: index,
		name: `P${index}`,
		avatar_color_hex: "#000000",
		uses_primary_addons: true,
		avatar_id: null,
		avatar_url: null,
		...over,
	};
}

beforeEach(() => {
	for (const fn of Object.values(session)) {
		fn.mockReset();
	}
	session.readProfileId.mockReturnValue(null);
	profiles.list.mockReset().mockResolvedValue([profile(1)]);
	profiles.replace.mockReset().mockResolvedValue(undefined);
	profiles.deleteData.mockReset().mockResolvedValue(undefined);
	profiles.verifyPin.mockReset();
	profiles.setPin.mockReset();
	profiles.clearPin.mockReset();
	event.locals.profileId = null;
	event.locals.pinVerified = false;
	userData.clearProfile.mockReset();
});

describe("selectProfile", () => {
	it("writes the cookie and enters the app for a known profile", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		await expect(
			selectProfile({ profileId: 2, remember: true }, issue),
		).rejects.toMatchObject({
			location: "/(protected)/(app)",
		});
		expect(session.writeProfileId).toHaveBeenCalledWith(2, true);
	});

	it("passes a 'don't remember' pick through to the cookie", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		await expect(
			selectProfile({ profileId: 2, remember: false }, issue),
		).rejects.toBeInstanceOf(Redirect);
		expect(session.writeProfileId).toHaveBeenCalledWith(2, false);
	});

	it("requires a PIN for a PIN-locked profile", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		await expect(selectProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			payload: { field: "pin" },
		});
		expect(profiles.verifyPin).not.toHaveBeenCalled();
		expect(session.writeProfileId).not.toHaveBeenCalled();
	});

	it("rejects an invalid PIN or lockout on a PIN-locked profile", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		profiles.verifyPin.mockResolvedValueOnce({
			unlocked: false,
			retryAfterSeconds: 0,
		});
		await expect(
			selectProfile({ profileId: 2, pin: "0000" }, issue),
		).rejects.toMatchObject({
			payload: { field: "pin", msg: expect.stringContaining("Incorrect") },
		});

		profiles.verifyPin.mockResolvedValueOnce({
			unlocked: false,
			retryAfterSeconds: 30,
		});
		await expect(
			selectProfile({ profileId: 2, pin: "0000" }, issue),
		).rejects.toMatchObject({
			payload: { field: "pin", msg: expect.stringContaining("30s") },
		});
		expect(session.writeProfileId).not.toHaveBeenCalled();
	});

	it("unlocks a PIN-locked profile without persistent remember and enters the app", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		profiles.verifyPin.mockResolvedValue({
			unlocked: true,
			retryAfterSeconds: 0,
		});
		await expect(
			selectProfile({ profileId: 2, remember: true, pin: "1234" }, issue),
		).rejects.toMatchObject({
			location: "/(protected)/(app)",
		});
		expect(profiles.verifyPin).toHaveBeenCalledWith(2, "1234");
		expect(session.writeProfileId).toHaveBeenCalledWith(2, false, true);
	});

	it("bounces back to the picker for an unknown profile", async () => {
		await expect(selectProfile({ profileId: 5 }, issue)).rejects.toMatchObject({
			location: "profiles",
		});
		expect(session.writeProfileId).not.toHaveBeenCalled();
	});
});

describe("createProfile", () => {
	it("fills the first free index and selects the new profile", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(3)]);
		await expect(
			createProfile(
				{
					name: "New",
					avatarId: undefined,
					colorHex: "#123456",
					remember: false,
				},
				issue,
			),
		).rejects.toBeInstanceOf(Redirect);

		const arg = profiles.replace.mock.calls[0][0];
		expect(arg.p_profiles.at(-1)).toMatchObject({
			profile_index: 2,
			name: "New",
			avatar_color_hex: "#123456",
		});
		expect(session.writeProfileId).toHaveBeenCalledWith(2, false);
	});

	it("refuses a seventh profile", async () => {
		profiles.list.mockResolvedValue([1, 2, 3, 4, 5, 6].map((i) => profile(i)));
		await expect(
			createProfile({ name: "New", colorHex: "#123456" }, issue),
		).rejects.toMatchObject({
			payload: { field: "name", msg: expect.stringContaining("maximum") },
		});
	});
});

describe("updateProfile", () => {
	it("merges the edited fields into just the target profile", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		await expect(
			updateProfile(
				{
					profileId: 2,
					name: "Renamed",
					colorHex: "#abcdef",
					avatarId: undefined,
					usesPrimaryAddons: "0",
				},
				issue,
			),
		).rejects.toBeInstanceOf(Redirect);

		const next = profiles.replace.mock.calls[0][0].p_profiles;
		expect(next[0]).toMatchObject({ profile_index: 1, name: "P1" });
		expect(next[1]).toMatchObject({
			name: "Renamed",
			avatar_color_hex: "#abcdef",
			uses_primary_addons: false,
		});
	});

	it("requires a valid PIN to edit a PIN-locked profile unless already verified", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		await expect(
			updateProfile({ profileId: 2, name: "X", colorHex: "#abcdef" }, issue),
		).rejects.toMatchObject({
			payload: { field: "pin" },
		});
		expect(profiles.replace).not.toHaveBeenCalled();

		profiles.verifyPin.mockResolvedValueOnce({
			unlocked: false,
			retryAfterSeconds: 0,
		});
		await expect(
			updateProfile(
				{ profileId: 2, name: "X", colorHex: "#abcdef", pin: "9999" },
				issue,
			),
		).rejects.toMatchObject({
			payload: { field: "pin", msg: expect.stringContaining("Incorrect") },
		});
		expect(profiles.replace).not.toHaveBeenCalled();

		profiles.verifyPin.mockResolvedValueOnce({
			unlocked: true,
			retryAfterSeconds: 0,
		});
		await expect(
			updateProfile(
				{ profileId: 2, name: "X", colorHex: "#abcdef", pin: "1234" },
				issue,
			),
		).rejects.toBeInstanceOf(Redirect);
		expect(profiles.verifyPin).toHaveBeenCalledWith(2, "1234");
		expect(profiles.replace).toHaveBeenCalledTimes(1);

		event.locals.profileId = 2;
		event.locals.pinVerified = true;
		await expect(
			updateProfile({ profileId: 2, name: "Y", colorHex: "#abcdef" }, issue),
		).rejects.toBeInstanceOf(Redirect);
		expect(profiles.verifyPin).toHaveBeenCalledTimes(2);
		expect(profiles.replace).toHaveBeenCalledTimes(2);
	});

	it("errors when the target is gone", async () => {
		profiles.list.mockResolvedValue([profile(1)]);
		await expect(
			updateProfile({ profileId: 4, name: "X", colorHex: "#abcdef" }, issue),
		).rejects.toMatchObject({ payload: { field: "name" } });
	});
});

describe("deleteProfile", () => {
	it("never deletes the primary profile", async () => {
		await expect(deleteProfile({ profileId: 1 }, issue)).rejects.toMatchObject({
			payload: { field: "profileId" },
		});
		expect(profiles.deleteData).not.toHaveBeenCalled();
	});

	it("removes the profile and clears the cookie if it was active", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		session.readProfileId.mockReturnValue(2);

		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			location: "profiles",
		});
		expect(profiles.deleteData).toHaveBeenCalledWith(2);
		expect(userData.clearProfile).not.toHaveBeenCalled();
		expect(profiles.replace.mock.calls[0][0].p_profiles).toHaveLength(1);
		expect(session.clearProfileId).toHaveBeenCalled();
	});

	it("clears this server's copy of the profile's data after Nuvio's", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		event.locals.session = { user: { id: "u" }, accountKey: "u" };

		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			location: "profiles",
		});
		expect(userData.clearProfile).toHaveBeenCalledWith("u", 2);
		expect(profiles.deleteData.mock.invocationCallOrder.at(-1)).toBeLessThan(
			userData.clearProfile.mock.invocationCallOrder[0],
		);
		event.locals.session = undefined;
	});

	it("drops the layout's cached profile list after a write", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		event.locals.session = { user: { id: "u" }, accountKey: "u" };
		await cache.set("profiles:u", [profile(1)], 60_000);

		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			location: "profiles",
		});
		expect(await cache.get("profiles:u")).toBeUndefined();
		event.locals.session = undefined;
	});

	it("refuses to delete a PIN-locked profile", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			payload: { field: "profileId", msg: expect.stringContaining("PIN") },
		});
		expect(profiles.deleteData).not.toHaveBeenCalled();
	});

	it("won't delete the last remaining profile", async () => {
		profiles.list.mockResolvedValue([profile(2)]);
		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			payload: {
				field: "profileId",
				msg: expect.stringContaining("at least one"),
			},
		});
	});
});

describe("setProfilePin & clearProfilePin", () => {
	it("sets a new PIN on an unlocked profile and updates the active session", async () => {
		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		profiles.setPin.mockResolvedValue({ ok: true, retryAfterSeconds: 0 });
		event.locals.profileId = 2;

		await expect(
			setProfilePin(
				{ profileId: 2, currentPin: "", newPin: "1234", confirmPin: "1234" },
				issue,
			),
		).rejects.toMatchObject({ location: "profiles" });

		expect(profiles.setPin).toHaveBeenCalledWith(2, "1234", null);
		expect(session.writeProfileId).toHaveBeenCalledWith(2, false, true);
		event.locals.profileId = null;
	});

	it("rejects mismatched confirmation or missing current PIN when already locked", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);

		await expect(
			setProfilePin(
				{
					profileId: 2,
					currentPin: "1234",
					newPin: "5678",
					confirmPin: "9999",
				},
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "confirmPin" } });

		await expect(
			setProfilePin(
				{ profileId: 2, currentPin: "", newPin: "5678", confirmPin: "5678" },
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "currentPin" } });
		expect(profiles.setPin).not.toHaveBeenCalled();
	});

	it("clears an existing PIN after verifying the current PIN", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		profiles.clearPin.mockResolvedValue({ ok: true, retryAfterSeconds: 0 });
		event.locals.profileId = 2;

		await expect(
			clearProfilePin({ profileId: 2, currentPin: "1234" }, issue),
		).rejects.toMatchObject({ location: "profiles" });

		expect(profiles.clearPin).toHaveBeenCalledWith(2, "1234");
		expect(session.writeProfileId).toHaveBeenCalledWith(2, false, false);
		event.locals.profileId = null;
	});

	it("reports invalid current PIN when clearProfilePin rejects", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);
		profiles.clearPin.mockResolvedValue({
			ok: false,
			reason: "invalid_pin",
			retryAfterSeconds: 0,
		});

		await expect(
			clearProfilePin({ profileId: 2, currentPin: "0000" }, issue),
		).rejects.toMatchObject({ payload: { field: "currentPin" } });
	});

	it("handles missing targets, locked/unsupported responses, and RPC errors on PIN forms", async () => {
		profiles.list.mockResolvedValue([profile(1)]);

		await expect(
			setProfilePin(
				{ profileId: 2, currentPin: "", newPin: "1234", confirmPin: "1234" },
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "newPin" } });

		await expect(
			clearProfilePin({ profileId: 2, currentPin: "1234" }, issue),
		).rejects.toMatchObject({ location: "profiles" });

		await expect(deleteProfile({ profileId: 2 }, issue)).rejects.toMatchObject({
			location: "profiles",
		});

		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);

		await expect(
			clearProfilePin({ profileId: 2, currentPin: "   " }, issue),
		).rejects.toMatchObject({ payload: { field: "currentPin" } });

		profiles.setPin.mockResolvedValue({
			ok: false,
			reason: "unsupported",
			retryAfterSeconds: 0,
		});
		await expect(
			setProfilePin(
				{
					profileId: 2,
					currentPin: "1234",
					newPin: "5678",
					confirmPin: "5678",
				},
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "newPin" } });

		profiles.list.mockResolvedValue([profile(1), profile(2)]);
		profiles.setPin.mockResolvedValue({
			ok: false,
			reason: "rejected",
			retryAfterSeconds: 0,
			message: "PIN must be 4 digits",
		});
		await expect(
			setProfilePin(
				{
					profileId: 2,
					currentPin: "",
					newPin: "5678",
					confirmPin: "5678",
				},
				issue,
			),
		).rejects.toMatchObject({
			payload: { field: "newPin", msg: "PIN must be 4 digits" },
		});
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);

		profiles.setPin.mockResolvedValue({
			ok: false,
			reason: "locked",
			retryAfterSeconds: 45,
		});
		await expect(
			setProfilePin(
				{
					profileId: 2,
					currentPin: "1234",
					newPin: "5678",
					confirmPin: "5678",
				},
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "currentPin" } });

		profiles.setPin.mockRejectedValue(new Error("boom"));
		await expect(
			setProfilePin(
				{
					profileId: 2,
					currentPin: "1234",
					newPin: "5678",
					confirmPin: "5678",
				},
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "newPin" } });

		profiles.clearPin.mockRejectedValue(new Error("boom"));
		await expect(
			clearProfilePin({ profileId: 2, currentPin: "1234" }, issue),
		).rejects.toMatchObject({ payload: { field: "currentPin" } });
	});

	it("handles locked retry and verifyPin network failures on selectProfile", async () => {
		profiles.list.mockResolvedValue([
			profile(1),
			profile(2, { pin_enabled: true }),
		]);

		profiles.verifyPin.mockResolvedValue({
			unlocked: false,
			retryAfterSeconds: 30,
		});
		await expect(
			selectProfile(
				{ profileId: 2, redirectTo: "/", remember: false, pin: "1234" },
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "pin" } });

		profiles.verifyPin.mockRejectedValue(new Error("network"));
		await expect(
			selectProfile(
				{ profileId: 2, redirectTo: "/", remember: false, pin: "1234" },
				issue,
			),
		).rejects.toMatchObject({ payload: { field: "pin" } });
	});
});
