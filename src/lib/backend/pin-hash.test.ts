import { describe, expect, it } from "vitest";
import * as cloudflare from "./pin-hash.cloudflare.ts";
import * as bun from "./pin-hash.ts";

describe("profile PIN hashes", () => {
	for (const [name, impl] of [
		["bun", bun],
		["cloudflare", cloudflare],
	] as const) {
		it(`${name}: verifies the right PIN and refuses a wrong one`, () => {
			const stored = impl.hashProfilePin("1234");
			expect(impl.verifyProfilePinHash("1234", stored)).toBe(true);
			expect(impl.verifyProfilePinHash("4321", stored)).toBe(false);
		});
	}

	it("cloudflare: records its cheaper cost and still reads the Bun format", () => {
		expect(cloudflare.hashProfilePin("1234").split(":")[2]).toBe("1024");
		expect(
			cloudflare.verifyProfilePinHash("1234", bun.hashProfilePin("1234")),
		).toBe(true);
	});

	it("cloudflare: refuses an unknown cost", () => {
		const [salt, hash] = cloudflare.hashProfilePin("1234").split(":");
		expect(cloudflare.verifyProfilePinHash("1234", `${salt}:${hash}:2`)).toBe(
			false,
		);
	});
});
