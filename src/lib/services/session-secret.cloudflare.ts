// Cloudflare build of `session-secret.ts`. `NUVIO_SESSION_SECRET` (a
// `wrangler secret`) wins; without it a secret is generated once and kept in
// the Durable Object's own SQLite, which outlives deploys the way the data
// volume does on Docker.
import { instanceStorage } from "../../../cloudflare/runtime/state.ts";

const TABLE = "nuvio_meta";
const KEY = "session-secret";

export function loadSessionSecret(fromEnv: string, _dataDir: string): string {
	if (fromEnv) {
		return fromEnv;
	}
	const sql = instanceStorage().sql;
	sql.exec(
		`CREATE TABLE IF NOT EXISTS ${TABLE} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
	);
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	const generated = [...bytes]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
	// Never clobbers one already there.
	sql.exec(
		`INSERT OR IGNORE INTO ${TABLE} (key, value) VALUES (?, ?)`,
		KEY,
		generated,
	);
	const row = sql
		.exec<{ value: string }>(`SELECT value FROM ${TABLE} WHERE key = ?`, KEY)
		.one();
	return row.value;
}
