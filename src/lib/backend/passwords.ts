/**
 * Password hashing for the built-in backend's accounts. `Bun.password`
 * (argon2id) here; `passwords.cloudflare.ts` in the Cloudflare build.
 */
export const passwords = {
	hash: (password: string): Promise<string> =>
		globalThis.Bun.password.hash(password),
	verify: (password: string, hash: string): Promise<boolean> =>
		globalThis.Bun.password.verify(password, hash),
};
