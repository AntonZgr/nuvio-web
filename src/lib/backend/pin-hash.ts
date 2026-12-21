import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Hashing for profile PINs. The Cloudflare build swaps in
// `pin-hash.cloudflare.ts` (a cheaper scrypt cost, to fit a Worker's CPU budget).

export function hashProfilePin(pin: string): string {
	const salt = randomBytes(16).toString("hex");
	const derived = scryptSync(pin, salt, 32).toString("hex");
	return `${salt}:${derived}`;
}

export function verifyProfilePinHash(pin: string, stored: string): boolean {
	const [salt, expectedHex] = stored.split(":");
	if (!(salt && expectedHex)) {
		return false;
	}
	const actual = scryptSync(pin, salt, 32);
	const expected = Buffer.from(expectedHex, "hex");
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}
