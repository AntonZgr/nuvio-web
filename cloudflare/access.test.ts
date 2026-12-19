import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { verifyAccess } from "./access.ts";

const TEAM = "myteam.cloudflareaccess.com";
const AUD = "aud-tag-123";
const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

let keyPair: CryptoKeyPair;
let otherPair: CryptoKeyPair;
let jwk: JsonWebKey & { kid: string };

const b64url = (bytes: Uint8Array | string) =>
	Buffer.from(
		typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes,
	).toString("base64url");

async function token(
	claims: Record<string, unknown>,
	{ kid = "k1", key = keyPair.privateKey, alg = "RS256" } = {},
): Promise<string> {
	const header = b64url(JSON.stringify({ alg, kid, typ: "JWT" }));
	const payload = b64url(JSON.stringify(claims));
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		key,
		new TextEncoder().encode(`${header}.${payload}`),
	);
	return `${header}.${payload}.${b64url(new Uint8Array(signature))}`;
}

const now = () => Math.floor(Date.now() / 1000);
const valid = () => ({
	aud: [AUD],
	iss: `https://${TEAM}`,
	exp: now() + 600,
	iat: now(),
	email: "me@example.com",
	sub: "user-1",
});

function request(jwt?: string, viaCookie = false): Request {
	const headers = new Headers();
	if (jwt && viaCookie) {
		headers.set("cookie", `a=b; CF_Authorization=${jwt}`);
	} else if (jwt) {
		headers.set("cf-access-jwt-assertion", jwt);
	}
	return new Request("https://nuvio.example.com/", { headers });
}

beforeAll(async () => {
	const params = {
		name: "RSASSA-PKCS1-v1_5",
		modulusLength: 2048,
		publicExponent: new Uint8Array([1, 0, 1]),
		hash: "SHA-256",
	};
	keyPair = (await crypto.subtle.generateKey(params, true, [
		"sign",
		"verify",
	])) as CryptoKeyPair;
	otherPair = (await crypto.subtle.generateKey(params, true, [
		"sign",
		"verify",
	])) as CryptoKeyPair;
	jwk = {
		...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)),
		kid: "k1",
	};
});

afterEach(() => vi.unstubAllGlobals());

function stubCerts() {
	const fetchMock = vi.fn(async (url: string) => {
		expect(url).toBe(`https://${TEAM}/cdn-cgi/access/certs`);
		return Response.json({ keys: [jwk] });
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

describe("verifyAccess", () => {
	it("accepts a valid token from the header or the cookie", async () => {
		stubCerts();
		const jwt = await token(valid());
		expect(await verifyAccess(request(jwt), env)).toEqual({
			email: "me@example.com",
			sub: "user-1",
		});
		expect(await verifyAccess(request(jwt, true), env)).toEqual({
			email: "me@example.com",
			sub: "user-1",
		});
	});

	it("refuses a missing token, or any token without configuration", async () => {
		stubCerts();
		expect(await verifyAccess(request(), env)).toBeNull();
		expect(await verifyAccess(request(await token(valid())), {})).toBeNull();
	});

	it("refuses a wrong audience, issuer, expiry or not-before", async () => {
		stubCerts();
		for (const claims of [
			{ ...valid(), aud: ["other"] },
			{ ...valid(), iss: "https://evil.cloudflareaccess.com" },
			{ ...valid(), exp: now() - 3600 },
			{ ...valid(), nbf: now() + 3600 },
		]) {
			expect(await verifyAccess(request(await token(claims)), env)).toBeNull();
		}
	});

	it("refuses a forged signature, an unknown key and alg tricks", async () => {
		stubCerts();
		expect(
			await verifyAccess(
				request(await token(valid(), { key: otherPair.privateKey })),
				env,
			),
		).toBeNull();
		expect(
			await verifyAccess(request(await token(valid(), { kid: "nope" })), env),
		).toBeNull();
		const unsigned = `${b64url(JSON.stringify({ alg: "none", kid: "k1" }))}.${b64url(JSON.stringify(valid()))}.`;
		expect(await verifyAccess(request(unsigned), env)).toBeNull();
		expect(await verifyAccess(request("garbage"), env)).toBeNull();
	});
});
