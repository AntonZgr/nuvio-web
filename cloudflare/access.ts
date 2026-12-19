/**
 * Cloudflare Access, checked by the Worker itself. Access sits in front of
 * the custom domain and adds a signed `Cf-Access-Jwt-Assertion` header to every
 * request it lets through. Checking that header here means a request that did
 * not come through Access (a `*.workers.dev` or preview URL left on, a route
 * on another hostname) gets nowhere either.
 *
 * Configure with:
 *   ACCESS_TEAM_DOMAIN  e.g. `myteam.cloudflareaccess.com`
 *   ACCESS_AUD          the Access application's "Application Audience (AUD) Tag"
 *
 * Without both the Worker refuses every dynamic request, unless
 * `ACCESS_DISABLED=true` (for `wrangler dev`, or a deliberately public instance).
 */

export interface AccessEnv {
	ACCESS_TEAM_DOMAIN?: string;
	ACCESS_AUD?: string;
	ACCESS_DISABLED?: string;
}

export interface AccessIdentity {
	email: string | null;
	sub: string;
}

interface Jwk extends JsonWebKey {
	kid: string;
}

const KEYS_TTL_MS = 60 * 60_000;
let keys: {
	team: string;
	fetchedAt: number;
	byKid: Map<string, CryptoKey>;
} | null = null;

function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> {
	const padded = input
		.replace(/-/g, "+")
		.replace(/_/g, "/")
		.padEnd(Math.ceil(input.length / 4) * 4, "=");
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function teamOrigin(domain: string): string {
	const host = domain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
	return `https://${host}`;
}

async function signingKeys(
	team: string,
	refresh: boolean,
): Promise<Map<string, CryptoKey>> {
	if (
		!refresh &&
		keys &&
		keys.team === team &&
		Date.now() - keys.fetchedAt < KEYS_TTL_MS
	) {
		return keys.byKid;
	}
	const response = await fetch(`${teamOrigin(team)}/cdn-cgi/access/certs`);
	if (!response.ok) {
		throw new Error(`Could not load Access signing keys: ${response.status}`);
	}
	const body = (await response.json()) as { keys: Jwk[] };
	const imported = await Promise.all(
		body.keys.map(
			async (jwk) =>
				[
					jwk.kid,
					await crypto.subtle.importKey(
						"jwk",
						jwk,
						{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
						false,
						["verify"],
					),
				] as const,
		),
	);
	const byKid = new Map<string, CryptoKey>(imported);
	keys = { team, fetchedAt: Date.now(), byKid };
	return byKid;
}

interface Claims {
	aud?: string | string[];
	iss?: string;
	exp?: number;
	nbf?: number;
	email?: string;
	sub?: string;
}

interface DecodedToken {
	header: { alg?: string; kid?: string };
	claims: Claims;
	signed: Uint8Array<ArrayBuffer>;
	signature: Uint8Array<ArrayBuffer>;
}

/** The token from the header, or the cookie Access also sets. */
function tokenOf(request: Request): string | undefined {
	return (
		request.headers.get("cf-access-jwt-assertion") ??
		request.headers
			.get("cookie")
			?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1]
	);
}

function decode(token: string): DecodedToken | null {
	const parts = token.split(".");
	if (parts.length !== 3) {
		return null;
	}
	try {
		const text = (part: string) =>
			JSON.parse(new TextDecoder().decode(base64UrlDecode(part)));
		return {
			header: text(parts[0]),
			claims: text(parts[1]),
			signed: new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
			signature: base64UrlDecode(parts[2]),
		};
	} catch {
		return null;
	}
}

async function keyFor(team: string, kid: string): Promise<CryptoKey | null> {
	const key = (await signingKeys(team, false)).get(kid);
	// keys rotate: one refetch before giving up
	return key ?? (await signingKeys(team, true)).get(kid) ?? null;
}

function claimsValid(claims: Claims, team: string, aud: string): boolean {
	const now = Math.floor(Date.now() / 1000);
	const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
	return (
		audiences.includes(aud) &&
		claims.iss === teamOrigin(team) &&
		typeof claims.exp === "number" &&
		claims.exp >= now - 30 &&
		!(typeof claims.nbf === "number" && claims.nbf > now + 30)
	);
}

/**
 * Verifies the Access token: RS256 signature by the team's current keys, the
 * application's audience, the team as issuer, and not expired. Returns the
 * identity, or null for a missing or invalid token.
 */
export async function verifyAccess(
	request: Request,
	env: AccessEnv,
): Promise<AccessIdentity | null> {
	const team = env.ACCESS_TEAM_DOMAIN;
	const aud = env.ACCESS_AUD;
	const token = tokenOf(request);
	const decoded = token ? decode(token) : null;
	if (!(decoded && team && aud)) {
		return null;
	}
	const { header, claims } = decoded;
	if (header.alg !== "RS256" || !header.kid) {
		return null;
	}
	const key = await keyFor(team, header.kid);
	const valid =
		key !== null &&
		(await crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			key,
			decoded.signature,
			decoded.signed,
		));
	if (!(valid && claimsValid(claims, team, aud))) {
		return null;
	}
	return { email: claims.email ?? null, sub: claims.sub ?? "" };
}

export function accessDisabled(env: AccessEnv): boolean {
	return env.ACCESS_DISABLED === "true" || env.ACCESS_DISABLED === "1";
}
