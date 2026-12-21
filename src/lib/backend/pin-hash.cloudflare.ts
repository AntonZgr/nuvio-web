import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Cloudflare build of `pin-hash.ts`. scrypt at its default cost (N = 16384)
// takes tens of ms of CPU, past the Workers Free plan's 10 ms per request, so
// new hashes use N = 1024 and record it: `<salt>:<hash>:<N>`. A 4-digit PIN
// has 10 000 values whatever the cost; the attempt lockout is what guards it.
// Hashes without a cost (the Bun format) verify at the default.

const COST = 1024;
const DEFAULT_COST = 16_384;

export function hashProfilePin(pin: string): string {
	const salt = randomBytes(16).toString("hex");
	const derived = scryptSync(pin, salt, 32, { N: COST }).toString("hex");
	return `${salt}:${derived}:${COST}`;
}

export function verifyProfilePinHash(pin: string, stored: string): boolean {
	const [salt, expectedHex, cost] = stored.split(":");
	if (!(salt && expectedHex)) {
		return false;
	}
	const n = cost === undefined ? DEFAULT_COST : Number(cost);
	if (!(n === COST || n === DEFAULT_COST)) {
		return false;
	}
	const actual = scryptSync(pin, salt, 32, { N: n });
	const expected = Buffer.from(expectedHex, "hex");
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}
