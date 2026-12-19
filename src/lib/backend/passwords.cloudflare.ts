// Cloudflare build of `passwords.ts`. A Worker has no argon2 and no memory to
// spare for one, so new hashes are PBKDF2-SHA256 through WebCrypto (100 000
// iterations, the most Workers allow), stored as
// `$pbkdf2-sha256$i=<n>$<salt>$<hash>` (base64url). Argon2 hashes carried over
// from a Docker instance can't be checked here: those users reset their
// password once.

const ITERATIONS = 100_000;
const PREFIX = "$pbkdf2-sha256$";
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/[=]+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
	const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function derive(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number,
): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
		key,
		256,
	);
	return new Uint8Array(bits);
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}

export const passwords = {
	async hash(password: string): Promise<string> {
		const salt = crypto.getRandomValues(new Uint8Array(16));
		const hash = await derive(password, salt, ITERATIONS);
		return `${PREFIX}i=${ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
	},

	async verify(password: string, stored: string): Promise<boolean> {
		if (!stored.startsWith(PREFIX)) {
			// argon2 / bcrypt from Bun: not verifiable here
			return false;
		}
		const [params, salt, hash] = stored.slice(PREFIX.length).split("$");
		const iterations = Number(params?.replace(/^i=/, ""));
		if (
			!(salt && hash && Number.isInteger(iterations)) ||
			iterations < 1 ||
			iterations > ITERATIONS
		) {
			return false;
		}
		return equal(
			await derive(password, fromBase64Url(salt), iterations),
			fromBase64Url(hash),
		);
	},
};
