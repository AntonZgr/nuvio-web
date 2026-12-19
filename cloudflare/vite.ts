import { existsSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const runtime = (file: string) =>
	fileURLToPath(new URL(`./runtime/${file}`, import.meta.url));

/** Modules a Worker lacks, and what stands in for them. */
const ALIASES: Record<string, string> = {
	"bun:sqlite": runtime("sqlite.ts"),
	bun: runtime("bun.ts"),
};

/** Provided by workerd itself: left as imports for Wrangler to resolve. */
const EXTERNAL = new Set(["cloudflare:sockets", "cloudflare:workers"]);

/** `x.ts` → its sibling `x.cloudflare.ts` when there is one, else `id` itself. */
function overrideOf(id: string): string {
	const [file, query = ""] = id.split("?");
	if (
		!file.endsWith(".ts") ||
		file.endsWith(".cloudflare.ts") ||
		file.includes("/node_modules/")
	) {
		return id;
	}
	const override = file.replace(/\.ts$/, ".cloudflare.ts");
	if (!existsSync(override)) {
		return id;
	}
	return query ? `${override}?${query}` : override;
}

/**
 * The Cloudflare build's server-side module swaps:
 *
 * - `bun:sqlite` and `bun` resolve to `cloudflare/runtime/`.
 * - Any source module `x.ts` with a sibling `x.cloudflare.ts` resolves to the
 *   sibling. That keeps each platform difference in one small file next to
 *   the code it replaces, and the Bun build untouched.
 *
 * Only the server environment is affected: the browser bundle never imports
 * these modules.
 */
export function cloudflarePlatform(): Plugin {
	return {
		name: "nuvio-cloudflare-platform",
		enforce: "pre",
		async resolveId(source, importer, options) {
			if (this.environment?.config.consumer !== "server") {
				return null;
			}
			if (EXTERNAL.has(source)) {
				return { id: source, external: true };
			}
			if (source in ALIASES) {
				return ALIASES[source];
			}
			const resolved = await this.resolve(source, importer, {
				...options,
				skipSelf: true,
			});
			if (!resolved || resolved.external) {
				return resolved;
			}
			const id = overrideOf(resolved.id);
			return id === resolved.id ? resolved : { ...resolved, id };
		},
	};
}

/** `NUVIO_TARGET=cloudflare bun run build` selects this build. */
export const isCloudflareBuild = process.env.NUVIO_TARGET === "cloudflare";
