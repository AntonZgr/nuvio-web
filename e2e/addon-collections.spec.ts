import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { signIn } from "./auth.ts";
import { collectRuntimeErrors } from "./errors.ts";

const ADMIN_EMAIL = process.env.NUVIO_TEST_EMAIL ?? "";
const ADMIN_PASSWORD = "built-in collection test password";

const RUN_STATEMENTS = `
const { Database } = require("bun:sqlite");
const db = new Database("/app/data/nuvio.sqlite");
for (const [sql, params] of JSON.parse(require("node:fs").readFileSync(0, "utf8"))) {
	db.prepare(sql).run(...params);
}`;

function runSql(statements: [string, (string | number)[]][]): void {
	execFileSync(
		"docker",
		[
			"exec",
			"-i",
			"-e",
			"BUN_BE_BUN=1",
			"nuvio-e2e",
			"/app/dist/server",
			"-e",
			RUN_STATEMENTS,
		],
		{ input: JSON.stringify(statements) },
	);
}

function hostAddress(): string {
	const address = Object.values(networkInterfaces())
		.flat()
		.find((entry) => entry?.family === "IPv4" && !entry.internal);
	if (!address) {
		throw new Error("No network address for the app's container to reach");
	}
	return address.address;
}

let server: Server;

test.beforeAll(async () => {
	const sources = [
		{ type: "movie", catalogId: "col.movies.1", name: "Netflix Top 10 Movies" },
		{ type: "series", catalogId: "col.series.2", name: "Netflix Top 10 Shows" },
		...Array.from({ length: 8 }, (_, index) => ({
			type: "movie",
			catalogId: `col.extra.${index + 3}`,
			name: `Collection Row ${index + 3}`,
		})),
	];

	server = createServer((request, response) => {
		const path = new URL(request.url ?? "/", "http://localhost").pathname;
		response.writeHead(200, { "content-type": "application/json" });

		if (path === "/manifest.json") {
			response.end(
				JSON.stringify({
					id: "tv.nuvio.e2e.collections",
					version: "1.0.0",
					name: "Collection Fixture",
					types: ["movie", "series", "collection"],
					idPrefixes: ["col:", "col-m-"],
					resources: ["catalog", "meta"],
					catalogs: [
						{
							type: "collection",
							id: "streaming-services",
							name: "Streaming Services",
						},
					],
				}),
			);
			return;
		}

		if (path === "/catalog/collection/streaming-services.json") {
			response.end(
				JSON.stringify({
					metas: [
						{
							id: "col:netflix",
							type: "collection",
							name: "Netflix",
							posterShape: "landscape",
						},
					],
				}),
			);
			return;
		}

		if (path === "/meta/collection/col%3Anetflix.json") {
			response.end(
				JSON.stringify({
					meta: {
						id: "col:netflix",
						type: "collection",
						name: "Netflix",
						description: "Nested catalogs inside Netflix.",
						collection: { sources },
					},
				}),
			);
			return;
		}

		if (path === "/catalog/movie/col.movies.1.json") {
			response.end(
				JSON.stringify({
					metas: [{ id: "col-m-1", type: "movie", name: "Alpha Film" }],
				}),
			);
			return;
		}

		if (path === "/catalog/series/col.series.2.json") {
			response.end(
				JSON.stringify({
					metas: [{ id: "col-s-1", type: "series", name: "Beta Series" }],
				}),
			);
			return;
		}

		const extraMatch = path.match(
			/^\/catalog\/movie\/(col\.extra\.\d+)\.json$/,
		);
		if (extraMatch) {
			const id = extraMatch[1];
			response.end(
				JSON.stringify({
					metas: [{ id: `item-${id}`, type: "movie", name: `Title ${id}` }],
				}),
			);
			return;
		}

		if (path === "/meta/movie/col-m-1.json") {
			response.end(
				JSON.stringify({
					meta: {
						id: "col-m-1",
						type: "movie",
						name: "Alpha Film",
						description: "Opened from collection hub.",
					},
				}),
			);
			return;
		}

		response.end(JSON.stringify({ metas: [] }));
	});
	await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
});

test.afterAll(async () => {
	await new Promise((resolve) => server.close(resolve));
	runSql([
		[
			"DELETE FROM settings WHERE key IN ('backends.default_url', 'backends.default_key')",
			[],
		],
		["DELETE FROM backend_users WHERE email = ?", [ADMIN_EMAIL.toLowerCase()]],
		// `admin-activity.spec.ts` counts every sign-in, this sign-up's included.
		["DELETE FROM sign_in_events WHERE email LIKE 'col-e2e-%@example.com'", []],
	]);
});

test("addon collections: renders nested source rows on /detail/collection and loads more batches", async ({
	page,
	context,
}) => {
	test.setTimeout(180_000);
	const errors = collectRuntimeErrors(page);
	const { port } = server.address() as AddressInfo;
	const addonManifest = `http://${hostAddress()}:${port}/manifest.json`;

	await signIn(context);
	await page.goto("/admin?tab=backends");
	const card = page.locator("[data-slot=card]", {
		hasText: "Built-in backend",
	});
	await expect(card).toBeVisible();
	const switchButton = card.getByRole("button", {
		name: "Use as the default backend",
	});
	if (
		await card.getByRole("button", { name: "Create my account" }).isVisible()
	) {
		await card.locator("#builtin-password").fill(ADMIN_PASSWORD);
		await card.getByRole("button", { name: "Create my account" }).click();
		await expect(card.getByText("You have an account on it.")).toBeVisible();
	}
	await switchButton.click();
	await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});

	await context.clearCookies();
	const email = `col-e2e-${Date.now()}@example.com`;
	await page.goto("/auth/sign-up");
	await page.getByLabel("Email").fill(email);
	await page
		.getByLabel("Password", { exact: true })
		.fill("collection test password");
	await page.getByRole("button", { name: "Create account" }).click();
	await expect(
		page.getByRole("heading", { name: "Who's watching?" }),
	).toBeVisible({ timeout: 15_000 });
	await page.getByRole("button", { name: "Add profile" }).click();
	await page.getByRole("dialog").getByLabel("Name").fill("Collector");
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Create" })
		.click();
	await expect(page).not.toHaveURL(/\/profiles/, { timeout: 15_000 });

	await page.goto("/settings/addons");
	await page.getByRole("button", { name: "Add addon" }).first().click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("Addon URL").fill(addonManifest);
	await dialog.getByRole("button", { name: "Add addon" }).click();
	await expect(dialog).toBeHidden({ timeout: 20_000 });

	await page.goto("/discover");
	const collectionCard = page.getByRole("link", {
		name: /Netflix, collection/,
	});
	await expect(collectionCard).toBeVisible({ timeout: 20_000 });
	await collectionCard.click();

	await expect(page).toHaveURL(/\/detail\/collection\/col%3Anetflix/);
	await expect(
		page.getByRole("heading", { name: "Netflix", level: 1 }),
	).toBeVisible({ timeout: 20_000 });
	await expect(page.getByText("Collection · Collection Fixture")).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Netflix Top 10 Movies" }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Netflix Top 10 Shows" }),
	).toBeVisible();
	await expect(page.getByRole("link", { name: /Alpha Film/ })).toBeVisible();
	await expect(page.getByRole("link", { name: /Beta Series/ })).toBeVisible();

	await expect(page.getByRole("button", { name: /Select stream/ })).toHaveCount(
		0,
	);
	await expect(
		page.getByRole("button", { name: /Add to library/ }),
	).toHaveCount(0);
	await expect(page.getByRole("button", { name: /Mark watched/ })).toHaveCount(
		0,
	);

	const showMore = page.getByRole("button", { name: "Show more (2)" });
	await expect(showMore).toBeVisible();
	await showMore.click();
	await expect(
		page.getByRole("heading", { name: "Collection Row 10" }),
	).toBeVisible({ timeout: 20_000 });
	await expect(showMore).toBeHidden();

	await page.getByRole("link", { name: /Alpha Film/ }).click();
	await expect(page).toHaveURL(/\/detail\/movie\/col-m-1/);
	await expect(
		page.getByRole("heading", { name: "Alpha Film", level: 1 }),
	).toBeVisible({ timeout: 20_000 });
	await expect(
		page.getByRole("button", { name: /Add to library/ }),
	).toBeVisible();

	expect(errors, "runtime errors").toEqual([]);
});
