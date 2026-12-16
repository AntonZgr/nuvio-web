import { describe, expect, it } from "vitest";
import { failureText, NETWORK_RETRIES, retryDelayMs } from "./failure.ts";
import { DownloadError } from "./hls.ts";
import { failureOf } from "./job.ts";

describe("failureText", () => {
	it("words each failure code", () => {
		expect(failureText("drm")).toBe(
			"This stream is DRM-protected, so it can't be downloaded.",
		);
		expect(failureText("http:404")).toBe("The source answered 404.");
		expect(failureText("network")).toBe("The connection dropped.");
		expect(failureText(`storage:${3 * 1024 ** 3}:${1024 ** 3}`)).toBe(
			"Not enough storage: this needs 3.0 GB, 1.0 GB is free.",
		);
		expect(failureText("storage:5:0")).toBe(
			"Not enough storage: this needs 5 B, 0 B is free.",
		);
	});

	it("reads an unknown code or legacy text as Failed", () => {
		expect(failureText("failed")).toBe("Failed");
		expect(failureText("Segment 3 answered 500.")).toBe("Failed");
		expect(failureText(null)).toBe("Failed");
	});
});

describe("failureOf", () => {
	it("keeps a download error's own code", () => {
		expect(failureOf(new DownloadError("no", "drm"))).toBe("drm");
	});

	it("reads a rejected fetch or body read as a dropped connection", () => {
		expect(failureOf(new TypeError("Load failed"))).toBe("network");
		expect(failureOf(new DOMException("gone", "NetworkError"))).toBe("network");
	});

	it("reads anything else as a plain failure", () => {
		expect(failureOf(new Error("boom"))).toBe("failed");
		expect(failureOf("nope")).toBe("failed");
	});
});

describe("retryDelayMs", () => {
	it("backs off on a dropped connection, capped", () => {
		expect(retryDelayMs("network", 1)).toBe(2000);
		expect(retryDelayMs("network", 2)).toBe(4000);
		expect(retryDelayMs("network", NETWORK_RETRIES)).toBeLessThanOrEqual(
			30_000,
		);
	});

	it("gives up after too many in a row", () => {
		expect(retryDelayMs("network", NETWORK_RETRIES + 1)).toBeNull();
		expect(retryDelayMs("network", 0)).toBeNull();
	});

	it("never retries what fails the same way every time", () => {
		expect(retryDelayMs("http:404", 1)).toBeNull();
		expect(retryDelayMs("drm", 1)).toBeNull();
		expect(retryDelayMs("failed", 1)).toBeNull();
	});
});
