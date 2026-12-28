import { expect, type Page, test } from "@playwright/test";
import { collectRuntimeErrors } from "./errors.ts";
import { serveFixtures } from "./fixtures.ts";

test.beforeEach(({ context }) => serveFixtures(context));

const zoomButton = (page: Page) =>
	page.getByRole("button", { name: "Zoom to fill" });

const scale = (page: Page) =>
	page.evaluate(() => {
		const transform = document.querySelector("video")?.style.transform ?? "";
		return Number(/scale\((.+)\)/.exec(transform)?.[1] ?? 1);
	});

async function playOnLoop(page: Page) {
	await page.waitForFunction(() => document.querySelector("video"));
	await page.evaluate(() => {
		const video = document.querySelector("video");
		if (video) {
			video.loop = true;
			void video.play().catch(() => {});
		}
	});
}

// letterbox.webm: a 640x268 picture inside a 640x360 frame, so 46 black lines
// above and below.
test("a video with black bars baked in fills the player on its own, until told not to", async ({
	page,
}) => {
	const errors = collectRuntimeErrors(page);
	await page.goto(
		"/dev/player?src=/e2e/letterbox.webm&subs=/e2e/sample.srt&sublangs=en",
	);
	await playOnLoop(page);

	await expect
		.poll(() => scale(page), { timeout: 20_000 })
		.toBeGreaterThan(1.3);
	expect(await scale(page)).toBeLessThan(1.45);

	// Inside the zoomed video the cue would be cropped with the picture.
	await page.keyboard.press("c");
	await expect(page.getByTestId("zoomed-cues")).toContainText(
		/subtitle line one|second cue/,
		{ timeout: 20_000 },
	);

	const player = page.getByRole("region", { name: "Video player" });
	await player.hover();
	await expect(zoomButton(page)).toHaveAttribute("aria-pressed", "true");
	await zoomButton(page).click();
	await expect.poll(() => scale(page)).toBe(1);
	await expect(page.getByTestId("zoomed-cues")).toHaveCount(0);
	// The next samples still see the bars: the viewer's choice stands.
	await page.waitForTimeout(5000);
	expect(await scale(page)).toBe(1);
	expect(errors, "runtime errors").toEqual([]);
});

test("a cross-origin file is measured through a CORS copy", async ({
	page,
}) => {
	const errors = collectRuntimeErrors(page);
	await page.goto("/dev/player?src=https://cdn.example/e2e/letterbox.webm");
	await playOnLoop(page);
	await expect
		.poll(() => scale(page), { timeout: 20_000 })
		.toBeGreaterThan(1.3);
	expect(
		await page.evaluate(() => document.querySelector("video")?.crossOrigin),
	).toBeNull();
	expect(errors, "runtime errors").toEqual([]);
});

test("on a screen wider than the video, zoom stops where the bars end", async ({
	page,
}) => {
	const errors = collectRuntimeErrors(page);
	await page.setViewportSize({ width: 1600, height: 500 });
	await page.goto(
		"/dev/player?src=https://cdn.example/e2e/letterbox.webm&fill=1",
	);
	await page.addStyleTag({ content: ".nuvio-player { height: 300px }" });
	await playOnLoop(page);
	// 1 / (1 - 2 * 24 / 180); filling the width would take 2.1.
	await expect
		.poll(() => scale(page), { timeout: 20_000 })
		.toBeCloseTo(1.364, 1);
	expect(errors, "runtime errors").toEqual([]);
});

test("a video without bars is left alone, and Z zooms it", async ({ page }) => {
	const errors = collectRuntimeErrors(page);
	await page.setViewportSize({ width: 1600, height: 500 });
	await page.goto("/dev/player?src=/e2e/sample.webm&fill=1");
	// The harness has no height of its own to fill.
	await page.addStyleTag({ content: ".nuvio-player { height: 300px }" });
	await playOnLoop(page);
	await page.waitForTimeout(10_000);
	expect(await scale(page)).toBe(1);

	await page.keyboard.press("z");
	await expect.poll(() => scale(page)).toBeGreaterThan(1.3);
	await expect(zoomButton(page)).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("z");
	await expect.poll(() => scale(page)).toBe(1);
	expect(errors, "runtime errors").toEqual([]);
});
