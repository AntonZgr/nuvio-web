import type { Database } from "bun:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 60_000;

export interface ProfilePinRow {
	user_id: string;
	profile_index: number;
	pin_hash: string | null;
	pin_failed_attempts: number;
	pin_locked_until: number | null;
}

export class BackendRpcError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

export function ensureProfilePinColumns(db: Database): void {
	const columns = new Set(
		db
			.query<{ name: string }, [string]>(
				"SELECT name FROM pragma_table_info(?)",
			)
			.all("backend_profiles")
			.map((col) => col.name),
	);
	if (!columns.has("pin_hash")) {
		db.run("ALTER TABLE backend_profiles ADD COLUMN pin_hash TEXT");
	}
	if (!columns.has("pin_failed_attempts")) {
		db.run(
			"ALTER TABLE backend_profiles ADD COLUMN pin_failed_attempts INTEGER NOT NULL DEFAULT 0",
		);
	}
	if (!columns.has("pin_locked_until")) {
		db.run("ALTER TABLE backend_profiles ADD COLUMN pin_locked_until INTEGER");
	}
}

function hashProfilePin(pin: string): string {
	const salt = randomBytes(16).toString("hex");
	const derived = scryptSync(pin, salt, 32).toString("hex");
	return `${salt}:${derived}`;
}

function verifyProfilePinHash(pin: string, stored: string): boolean {
	const [salt, expectedHex] = stored.split(":");
	if (!(salt && expectedHex)) {
		return false;
	}
	const actual = scryptSync(pin, salt, 32);
	const expected = Buffer.from(expectedHex, "hex");
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function requireProfile(
	db: Database,
	userId: string,
	profileId: number,
): ProfilePinRow {
	const row = db
		.query<ProfilePinRow, [string, number]>(
			"SELECT user_id, profile_index, pin_hash, pin_failed_attempts, pin_locked_until FROM backend_profiles WHERE user_id = ? AND profile_index = ?",
		)
		.get(userId, profileId);
	if (!row) {
		throw new BackendRpcError(404, "P0002", "Profile not found");
	}
	return row;
}

function checkAndVerifyPin(
	db: Database,
	row: ProfilePinRow,
	pin: string,
	now: number,
): { ok: boolean; retryAfterSeconds: number } {
	if (row.pin_locked_until !== null && row.pin_locked_until > now) {
		return {
			ok: false,
			retryAfterSeconds: Math.max(
				1,
				Math.ceil((row.pin_locked_until - now) / 1000),
			),
		};
	}
	if (!row.pin_hash) {
		return { ok: true, retryAfterSeconds: 0 };
	}
	if (verifyProfilePinHash(pin, row.pin_hash)) {
		db.query(
			"UPDATE backend_profiles SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE user_id = ? AND profile_index = ?",
		).run(row.user_id, row.profile_index);
		return { ok: true, retryAfterSeconds: 0 };
	}
	const attempts = row.pin_failed_attempts + 1;
	const lockedUntil = attempts >= PIN_MAX_ATTEMPTS ? now + PIN_LOCK_MS : null;
	db.query(
		"UPDATE backend_profiles SET pin_failed_attempts = ?, pin_locked_until = ? WHERE user_id = ? AND profile_index = ?",
	).run(attempts, lockedUntil, row.user_id, row.profile_index);
	return {
		ok: false,
		retryAfterSeconds: lockedUntil ? Math.ceil(PIN_LOCK_MS / 1000) : 0,
	};
}

function assertCurrentPinValid(
	db: Database,
	row: ProfilePinRow,
	currentPin: string | null,
	now: number,
): void {
	if (!row.pin_hash) {
		return;
	}
	const check = checkAndVerifyPin(db, row, currentPin ?? "", now);
	if (check.ok) {
		return;
	}
	if (check.retryAfterSeconds > 0) {
		throw new BackendRpcError(429, "429", "Too many PIN attempts");
	}
	throw new BackendRpcError(403, "42501", "Invalid current PIN");
}

export interface ProfilePinContext {
	db: Database;
	userId: string;
	profileId: number;
	now: number;
}

export function verifyProfilePinRecord(
	ctx: ProfilePinContext,
	pin: string,
): { unlocked: boolean; retry_after_seconds: number } {
	const row = requireProfile(ctx.db, ctx.userId, ctx.profileId);
	const result = checkAndVerifyPin(ctx.db, row, pin, ctx.now);
	return {
		unlocked: result.ok,
		retry_after_seconds: result.retryAfterSeconds,
	};
}

export function setProfilePinRecord(
	ctx: ProfilePinContext,
	pin: string,
	currentPin: string | null,
): void {
	if (!/^\d{4}$/.test(pin)) {
		throw new BackendRpcError(400, "22023", "PIN must be exactly 4 digits");
	}
	const row = requireProfile(ctx.db, ctx.userId, ctx.profileId);
	assertCurrentPinValid(ctx.db, row, currentPin, ctx.now);
	const hash = hashProfilePin(pin);
	ctx.db
		.query(
			"UPDATE backend_profiles SET pin_hash = ?, pin_failed_attempts = 0, pin_locked_until = NULL, updated_at = ? WHERE user_id = ? AND profile_index = ?",
		)
		.run(hash, ctx.now, ctx.userId, ctx.profileId);
}

export function clearProfilePinRecord(
	ctx: ProfilePinContext,
	currentPin: string | null,
): void {
	const row = requireProfile(ctx.db, ctx.userId, ctx.profileId);
	assertCurrentPinValid(ctx.db, row, currentPin, ctx.now);
	ctx.db
		.query(
			"UPDATE backend_profiles SET pin_hash = NULL, pin_failed_attempts = 0, pin_locked_until = NULL, updated_at = ? WHERE user_id = ? AND profile_index = ?",
		)
		.run(ctx.now, ctx.userId, ctx.profileId);
}
