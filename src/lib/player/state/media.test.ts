import { describe, expect, it, vi } from "vitest";
import { openFixSession } from "./media.svelte.ts";

const PREF = { languages: ["eng"], track: null };

describe("openFixSession server transcode opt-in gate", () => {
	it("keeps in-browser transmux active when server transcoding is disabled", async () => {
		const browserSession = {
			audioTracks: [],
			activeAudioTrack: 0,
			selectAudioTrack: vi.fn(),
			attach: vi.fn(() => () => {}),
			dispose: vi.fn(),
		};
		const prepareInBrowser = vi.fn(async () => browserSession as never);
		const prepareOnServer = vi.fn();

		const result = await openFixSession(
			"https://example.test/a.mkv",
			"container",
			PREF,
			{
				audioRisky: false,
				serverTranscodeEnabled: false,
				videoBlocked: false,
				prepareInBrowser,
				prepareOnServer,
			},
		);

		expect(result).toBe(browserSession);
		expect(prepareInBrowser).toHaveBeenCalledOnce();
		expect(prepareOnServer).not.toHaveBeenCalled();
	});

	it("returns null without contacting server transcode when disabled", async () => {
		const prepareInBrowser = vi.fn(async () => null);
		const prepareOnServer = vi.fn();

		const containerNull = await openFixSession(
			"https://example.test/a.mkv",
			"silent",
			PREF,
			{
				audioRisky: true,
				serverTranscodeEnabled: false,
				videoBlocked: false,
				prepareInBrowser,
				prepareOnServer,
			},
		);
		const videoBlocked = await openFixSession(
			"https://example.test/hevc.mkv",
			"video",
			PREF,
			{
				audioRisky: false,
				serverTranscodeEnabled: false,
				videoBlocked: true,
				prepareInBrowser,
				prepareOnServer,
			},
		);

		expect(containerNull).toBeNull();
		expect(videoBlocked).toBeNull();
		expect(prepareOnServer).not.toHaveBeenCalled();
	});

	it("invokes server transcode fallback when operator opt-in is enabled", async () => {
		const serverSession = {
			audioTracks: [],
			activeAudioTrack: 0,
			selectAudioTrack: vi.fn(),
			attach: vi.fn(() => () => {}),
			dispose: vi.fn(),
		};
		const prepareInBrowser = vi.fn(async () => null);
		const prepareOnServer = vi.fn(async () => serverSession as never);

		const result = await openFixSession(
			"https://example.test/hevc.mkv",
			"video",
			PREF,
			{
				audioRisky: false,
				serverTranscodeEnabled: true,
				videoBlocked: true,
				headers: { referer: "https://example.test" },
				prepareInBrowser,
				prepareOnServer,
			},
		);

		expect(result).toBe(serverSession);
		expect(prepareOnServer).toHaveBeenCalledWith(
			"https://example.test/hevc.mkv",
			PREF,
			{
				headers: { referer: "https://example.test" },
				forceVideoTranscode: true,
				forceAudioTranscode: false,
			},
		);
	});
});
