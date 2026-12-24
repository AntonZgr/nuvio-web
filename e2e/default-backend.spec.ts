import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { expect, test } from "@playwright/test";
import { collectRuntimeErrors } from "./errors.ts";
import { E2E_SESSION_SECRET } from "./session-secret.ts";

/**
 * First-boot default backend seeding and first-admin bootstrap: each describe
 * block starts a fresh container from the already-built `nuvio-e2e` image on
 * its own port so boot env vars run against an empty SQLite database without
 * touching the shared `:3000` test instance.
 */
const BUILTIN_CONTAINER = "nuvio-e2e-default-builtin";
const BUILTIN_PORT = 3018;
const BUILTIN_ORIGIN = `http://localhost:${BUILTIN_PORT}`;

const EXTERNAL_CONTAINER = "nuvio-e2e-default-external";
const EXTERNAL_PORT = 3019;
const EXTERNAL_ORIGIN = `http://localhost:${EXTERNAL_PORT}`;

const DISCOVERED_KEY = "sb_publishable_e2e_discovered";

function docker(...args: string[]): string {
	return execFileSync("docker", args, { encoding: "utf8" });
}

/** A container left by an aborted run, or none. */
function removeContainer(name: string): void {
	try {
		docker("rm", "--force", name);
	} catch {
		// Nothing to remove.
	}
}

async function waitForHealth(origin: string): Promise<void> {
	await expect
		.poll(
			() =>
				fetch(`${origin}/api/health`).then(
					(response) => response.ok,
					() => false,
				),
			{ timeout: 60_000 },
		)
		.toBe(true);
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

test.describe("default backend: builtin boot seeding and first-admin bootstrap", () => {
	test.use({ baseURL: BUILTIN_ORIGIN });

	test.beforeAll(async () => {
		test.setTimeout(90_000);
		const image = docker(
			"inspect",
			"--format",
			"{{.Image}}",
			"nuvio-e2e",
		).trim();
		removeContainer(BUILTIN_CONTAINER);
		docker(
			"run",
			"--detach",
			"--name",
			BUILTIN_CONTAINER,
			"--publish",
			`${BUILTIN_PORT}:3000`,
			"--env",
			`NUVIO_SESSION_SECRET=${E2E_SESSION_SECRET}`,
			"--env",
			"NUVIO_DEFAULT_BACKEND=builtin",
			"--env",
			"NUVIO_ADMIN_EMAILS=first-admin@example.com,second-admin@example.com",
			image,
		);
		await waitForHealth(BUILTIN_ORIGIN);
	});

	test.afterAll(() => {
		removeContainer(BUILTIN_CONTAINER);
	});

	test("seeds builtin at boot, allows only the first admin sign-up, and persists admin resets across restarts", async ({
		page,
		browser,
	}) => {
		test.setTimeout(150_000);
		const errors = collectRuntimeErrors(page);

		// First boot points auth screens directly at this server's built-in backend.
		await page.goto("/auth/sign-in");
		await expect(page.getByTestId("backend-target")).toContainText(
			"This server",
		);
		await page.goto("/auth/sign-up");
		await expect(page.getByTestId("backend-target")).toContainText(
			"This server",
		);

		// First NUVIO_ADMIN_EMAILS address signs up on /auth/sign-up with zero api.nuvio.tv session.
		await page.getByLabel("Email").fill("first-admin@example.com");
		await page
			.getByLabel("Password", { exact: true })
			.fill("first admin password");
		await page.getByRole("button", { name: "Create account" }).click();
		await expect(
			page.getByRole("heading", { name: "Who's watching?" }),
		).toBeVisible({ timeout: 15_000 });

		// Built-in avatar catalog images load via same-origin paths (not boot `localhost`).
		await page.getByRole("button", { name: "Add profile" }).click();
		const createDialog = page.getByRole("dialog");
		const sunAvatar = createDialog.locator('img[alt="Sun"]');
		await expect(sunAvatar).toBeVisible();
		await expect(sunAvatar).toHaveAttribute(
			"src",
			/^\/api\/nuvio\/storage\/v1\/object\/public\/avatars\/built-in\//,
		);
		await expect
			.poll(() =>
				sunAvatar.evaluate((img) => {
					const el = img as HTMLImageElement;
					return el.complete && el.naturalWidth > 0;
				}),
			)
			.toBe(true);
		await createDialog.getByRole("button", { name: "Cancel" }).click();

		await page.goto("/admin?tab=backends");
		const builtInCard = page.locator("[data-slot=card]", {
			hasText: "Built-in backend",
		});
		await expect(
			builtInCard.getByText("In use as the default backend"),
		).toBeVisible();
		await expect(
			builtInCard.getByText("You have an account on it."),
		).toBeVisible();

		// Wait for the streamed default backend form to populate before interacting.
		const defaultUrlInput = page.locator("#default-backend-url");
		await expect(defaultUrlInput).toHaveValue("http://localhost/api/nuvio", {
			timeout: 15_000,
		});

		// Once an admin exists, /auth/sign-up rejects a second admin address (403 -> error alert).
		const secondContext = await browser.newContext({
			baseURL: BUILTIN_ORIGIN,
		});
		try {
			const secondPage = await secondContext.newPage();
			const secondErrors = collectRuntimeErrors(secondPage);
			await secondPage.goto("/auth/sign-up");
			await secondPage.getByLabel("Email").fill("second-admin@example.com");
			await secondPage
				.getByLabel("Password", { exact: true })
				.fill("second admin password");
			await secondPage.getByRole("button", { name: "Create account" }).click();
			await expect(
				secondPage.getByText(
					"Unable to create your account right now. Please try again.",
				),
			).toBeVisible({ timeout: 15_000 });
			await expect(secondPage).toHaveURL(/\/auth\/sign-up/);
			expect(secondErrors).toEqual([]);
		} finally {
			await secondContext.close();
		}

		// Resetting default backend back to the official API in /admin clears built-in sessions
		// and survives container restarts (boot seed does not overwrite admin choice).
		await defaultUrlInput.fill("");
		await page
			.locator("[data-slot=card]", { hasText: "Default backend" })
			.getByRole("button", { name: "Save" })
			.click();
		await page
			.waitForLoadState("networkidle", { timeout: 8000 })
			.catch(() => {});
		await page.goto("/admin");
		await expect(page).toHaveURL(/\/auth\/sign-in/, { timeout: 15_000 });
		await expect(page.getByTestId("backend-target")).toContainText("Nuvio");

		docker("restart", BUILTIN_CONTAINER);
		await waitForHealth(BUILTIN_ORIGIN);

		const restartContext = await browser.newContext({
			baseURL: BUILTIN_ORIGIN,
		});
		try {
			const restartPage = await restartContext.newPage();
			await restartPage.goto("/auth/sign-in");
			await expect(restartPage.getByTestId("backend-target")).toContainText(
				"Nuvio",
			);
		} finally {
			await restartContext.close();
		}

		expect(errors).toEqual([]);
	});
});

test.describe("default backend: external URL discovery without key env var", () => {
	test.use({ baseURL: EXTERNAL_ORIGIN });

	let stubServer: Server;
	let stubOrigin = "";
	let wellKnownHits = 0;
	const tokenApiKeys: string[] = [];

	test.beforeAll(async () => {
		test.setTimeout(90_000);
		stubServer = createServer((request, response) => {
			const url = new URL(request.url ?? "/", "http://127.0.0.1");
			const json = (status: number, body: unknown) => {
				response.writeHead(status, { "content-type": "application/json" });
				response.end(JSON.stringify(body));
			};

			if (request.method === "GET" && url.pathname === "/.well-known/nuvio") {
				wellKnownHits += 1;
				json(200, {
					version: 1,
					service: "nuvio",
					self_hosted: true,
					backend_url: "http://ignored.local",
					publishable_key: DISCOVERED_KEY,
					capabilities: { email_password_auth: true },
				});
				return;
			}
			if (request.method === "POST" && url.pathname === "/auth/v1/token") {
				const apikey = request.headers.apikey;
				if (typeof apikey === "string") {
					tokenApiKeys.push(apikey);
				}
				json(200, {
					access_token: "ext-access-token",
					refresh_token: "ext-refresh-token",
					expires_in: 3600,
					token_type: "bearer",
					user: {
						id: "11111111-1111-4111-8111-111111111111",
						email: "ext-admin@example.com",
					},
				});
				return;
			}
			if (request.method === "GET" && url.pathname === "/auth/v1/user") {
				json(200, {
					id: "11111111-1111-4111-8111-111111111111",
					email: "ext-admin@example.com",
				});
				return;
			}
			if (url.pathname.startsWith("/rest/v1/")) {
				json(200, []);
				return;
			}
			json(404, { error: "not_found" });
		});
		await new Promise<void>((resolve) =>
			stubServer.listen(0, "0.0.0.0", resolve),
		);
		const { port } = stubServer.address() as AddressInfo;
		stubOrigin = `http://${hostAddress()}:${port}`;

		const image = docker(
			"inspect",
			"--format",
			"{{.Image}}",
			"nuvio-e2e",
		).trim();
		removeContainer(EXTERNAL_CONTAINER);
		docker(
			"run",
			"--detach",
			"--name",
			EXTERNAL_CONTAINER,
			"--publish",
			`${EXTERNAL_PORT}:3000`,
			"--env",
			`NUVIO_SESSION_SECRET=${E2E_SESSION_SECRET}`,
			"--env",
			`NUVIO_DEFAULT_BACKEND=${stubOrigin}`,
			"--env",
			"NUVIO_ADMIN_EMAILS=ext-admin@example.com",
			image,
		);
		await waitForHealth(EXTERNAL_ORIGIN);
	});

	test.afterAll(async () => {
		removeContainer(EXTERNAL_CONTAINER);
		await new Promise((resolve) => stubServer.close(resolve));
	});

	test("discovers the publishable key via /.well-known/nuvio and authenticates an admin onto /admin", async ({
		page,
	}) => {
		test.setTimeout(120_000);
		const errors = collectRuntimeErrors(page);

		expect(wellKnownHits).toBeGreaterThanOrEqual(1);

		await page.goto("/auth/sign-in");
		await expect(page.getByTestId("backend-target")).toContainText(
			new URL(stubOrigin).host,
		);

		await page.getByLabel("Email").fill("ext-admin@example.com");
		await page
			.getByLabel("Password", { exact: true })
			.fill("external admin password");
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(
			page.getByRole("heading", { name: "Who's watching?" }),
		).toBeVisible({ timeout: 15_000 });
		expect(tokenApiKeys).toContain(DISCOVERED_KEY);

		await page.goto("/admin?tab=backends");
		await expect(page.locator("#default-backend-url")).toHaveValue(stubOrigin, {
			timeout: 15_000,
		});
		await expect(page.locator("#default-backend-key")).toHaveValue(
			DISCOVERED_KEY,
		);

		expect(errors).toEqual([]);
	});
});
