import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Opens (creating the directory if need be) the instance's SQLite file. The
 * Cloudflare build swaps in `database-file.cloudflare.ts`, which opens the
 * Durable Object's own database instead.
 */
export function openDatabaseFile(directory: string, name: string): Database {
	mkdirSync(directory, { recursive: true });
	return new Database(path.join(directory, name));
}
