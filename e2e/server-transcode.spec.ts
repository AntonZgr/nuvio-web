import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { collectRuntimeErrors } from "./errors.ts";

const SAMPLE_WEBM = readFileSync(resolve("static/e2e/sample.webm"));
const TRANSCODE_MIME = 'video/webm; codecs="vp8,vorbis"';

interface ProbeBody {
	url?: string;
	forceVideoTranscode?: boolean;
	forceAudioTranscode?: boolean;
}

function harnessUrl(
	origin: string,
	srcPath: string,
	params: Record<string, string> = {},
): string {
	const search = new URLSearchParams({
		src: `${origin}${srcPath}`,
		...params,
	});
	return `/dev/player?${search.toString()}`;
}

async function mockUnplayableStream(
	page: Page,
	pathPattern: string,
	onMediaRequest?: () => void,
) {
	await page.route(pathPattern, (route) => {
		if (route.request().resourceType() === "media") {
			onMediaRequest?.();
		}
		return route.fulfill({
			status: 200,
			contentType: "video/x-matroska",
			body: "not a playable container",
		});
	});
}

async function mockTranscodeSession(page: Page, sessionId: string) {
	const probeBodies: ProbeBody[] = [];

	await page.route("**/api/player/transcode", async (route) => {
		if (route.request().method() !== "POST") {
			return route.continue();
		}
		probeBodies.push(route.request().postDataJSON() as ProbeBody);
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				sessionId,
				duration: 7.8,
				mime: TRANSCODE_MIME,
				videoCodec: "vp8",
				canCopyVideo: false,
				audioTracks: [
					{
						id: 0,
						label: "English",
						language: "en",
						original: true,
						copy: false,
					},
				],
			}),
		});
	});
	await page.route(`**/api/player/transcode/${sessionId}/stream*`, (route) =>
		route.fulfill({
			status: 200,
			contentType: "video/webm",
			body: SAMPLE_WEBM,
		}),
	);
	await page.route(`**/api/player/transcode/${sessionId}`, (route) =>
		route.request().method() === "DELETE"
			? route.fulfill({ status: 204 })
			: route.continue(),
	);

	return probeBodies;
}

async function expectBlobPlayback(page: Page) {
	await expect
		.poll(
			() =>
				page.evaluate(() => {
					const video = document.querySelector("video");
					void video?.play().catch(() => {});
					return Boolean(
						video?.currentSrc.startsWith("blob:") && video.currentTime > 1,
					);
				}),
			{ timeout: 20_000 },
		)
		.toBe(true);
	await expect(page.getByText(/can't play|couldn't play/i)).toHaveCount(0);
}

test("unplayable container stream falls back to server transcode and plays", async ({
	page,
}, testInfo) => {
	const origin = testInfo.project.use.baseURL ?? "http://localhost:3000";
	const errors = collectRuntimeErrors(page);
	await mockUnplayableStream(page, "**/e2e/mock-unplayable.mkv");
	const probeBodies = await mockTranscodeSession(
		page,
		"e2e-transcode-container",
	);

	await page.goto(
		harnessUrl(origin, "/e2e/mock-unplayable.mkv", {
			transcode: "1",
		}),
	);

	await expectBlobPlayback(page);
	expect(probeBodies.length).toBeGreaterThanOrEqual(1);
	expect(probeBodies[0]?.url).toBe(`${origin}/e2e/mock-unplayable.mkv`);
	expect(errors, "runtime errors").toEqual([]);
});

test("pre-blocked video codec goes straight to server transcode without probing direct media", async ({
	page,
}, testInfo) => {
	const origin = testInfo.project.use.baseURL ?? "http://localhost:3000";
	const errors = collectRuntimeErrors(page);
	let directMediaRequests = 0;
	await mockUnplayableStream(page, "**/e2e/blocked-hevc.mkv", () => {
		directMediaRequests += 1;
	});
	const probeBodies = await mockTranscodeSession(page, "e2e-transcode-blocked");

	await page.goto(
		harnessUrl(origin, "/e2e/blocked-hevc.mkv", {
			transcode: "1",
			videoBlocked: "1",
		}),
	);

	await expectBlobPlayback(page);
	expect(directMediaRequests).toBe(0);
	expect(probeBodies).toHaveLength(1);
	expect(probeBodies[0]).toMatchObject({
		url: `${origin}/e2e/blocked-hevc.mkv`,
		forceVideoTranscode: true,
	});
	expect(errors, "runtime errors").toEqual([]);
});

test("unplayable container does not call server transcode when setting is off", async ({
	page,
}, testInfo) => {
	const origin = testInfo.project.use.baseURL ?? "http://localhost:3000";
	const errors = collectRuntimeErrors(page);
	let transcodeCalls = 0;
	await mockUnplayableStream(page, "**/e2e/mock-unplayable.mkv");
	await page.route("**/api/player/transcode*", (route) => {
		transcodeCalls += 1;
		return route.abort();
	});

	await page.goto(harnessUrl(origin, "/e2e/mock-unplayable.mkv"));

	await expect(
		page.getByRole("heading", { name: "Can't play this source" }),
	).toBeVisible({
		timeout: 15_000,
	});
	expect(transcodeCalls).toBe(0);
	expect(errors, "runtime errors").toEqual([]);
});
