// Cloudflare build of `database-file.ts`: there is no file system, the data
// lives in the SQLite database of the `NuvioInstance` Durable Object. `Database`
// here is `cloudflare/runtime/sqlite.ts`, aliased over `bun:sqlite`.
import { Database } from "bun:sqlite";

export function openDatabaseFile(_directory: string, name: string): Database {
	return new Database(name);
}
