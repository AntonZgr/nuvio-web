import { describe, expect, it } from "vitest";
import { extractPinDigits, PIN_LENGTH } from "./pin-otp-helpers.ts";

describe("pin-otp-helpers", () => {
	it("extracts numeric digits and caps pasted text at 4 digits", () => {
		expect(PIN_LENGTH).toBe(4);
		expect(extractPinDigits("12-34 ab")).toBe("1234");
		expect(extractPinDigits("123456")).toBe("1234");
		expect(extractPinDigits("abc")).toBe("");
	});
});
