/**
 * Test harness: runs the unit suite's database code through the Cloudflare
 * `bun:sqlite` stand-in (`sqlite.ts`) instead of Bun's own driver.
 *
 *   NUVIO_SQLITE_SHIM=1 bun run test:unit
 *
 * `vitest.config.ts` then aliases `bun:sqlite` to this module. Each
 * `new Database()` gets a fresh in-memory database behind a minimal
 * `DurableObjectStorage` (`sql.exec` cursors, `transactionSync`), built on the
 * real driver, which is loaded under a name the alias doesn't catch. It
 * refuses what a Durable Object refuses (`BEGIN`/`COMMIT`, `PRAGMA
 * journal_mode`), so a query the shim would let through to a real Durable
 * Object fails here too.
 */
import { Database as ShimDatabase } from "./sqlite.ts";
import { setInstanceStorage } from "./state.ts";

type RealDatabase = import("bun:sqlite").Database;
// Built at run time so neither the alias nor a formatter turns it back into
// "bun:sqlite", which would load this very module.
const driver = ["bun", "sqlite"].join(":");
const { Database: Real } = (await import(
	/* @vite-ignore */ driver
)) as typeof import("bun:sqlite");

const REFUSED =
	/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b|PRAGMA\s+journal_mode/i;

function statements(sql: string): number {
	return sql
		.replace(/'(?:[^']|'')*'/g, "''")
		.split(";")
		.filter((part) => part.replace(/--[^\n]*/g, "").trim()).length;
}

function cursor(rows: Record<string, unknown>[], values: unknown[][]) {
	let index = 0;
	const iterator = {
		next: () =>
			index < rows.length
				? { done: false, value: rows[index++] }
				: { done: true, value: undefined },
		[Symbol.iterator]() {
			return iterator;
		},
		toArray: () => rows.slice(index),
		one: () => {
			if (rows.length !== 1) {
				throw new Error(`Expected exactly one row, got ${rows.length}`);
			}
			return rows[0];
		},
		raw: () => ({ toArray: () => values }),
		rowsRead: 0,
		rowsWritten: 0,
		columnNames: Object.keys(rows[0] ?? {}),
	};
	return iterator;
}

function fakeStorage(db: RealDatabase): DurableObjectStorage {
	let inTransaction = false;
	return {
		sql: {
			exec(query: string, ...bindings: unknown[]) {
				if (REFUSED.test(query)) {
					throw new Error(
						`Durable Objects refuse: ${query.trim().split("\n")[0]}`,
					);
				}
				if (
					bindings.some(
						(value) => typeof value === "boolean" || value === undefined,
					)
				) {
					throw new TypeError(
						"Durable Object SQL bindings must be string, number, null or ArrayBuffer",
					);
				}
				if (bindings.length === 0 && statements(query) > 1) {
					db.run(query);
					return cursor([], []);
				}
				const args = bindings.map((value) =>
					value instanceof ArrayBuffer ? new Uint8Array(value) : value,
				);
				const statement = db.query(query);
				const rows = statement.all(...(args as never[])) as Record<
					string,
					unknown
				>[];
				return cursor(
					rows,
					rows.map((row) => Object.values(row)),
				);
			},
		},
		transactionSync<T>(fn: () => T): T {
			if (inTransaction) {
				throw new Error("transactionSync cannot nest");
			}
			inTransaction = true;
			try {
				return db.transaction(fn)();
			} finally {
				inTransaction = false;
			}
		},
	} as unknown as DurableObjectStorage;
}

export class Database extends ShimDatabase {
	constructor(filename?: string, options?: unknown) {
		super(filename, options);
		const db = new Real(":memory:");
		// Durable Objects enforce foreign keys by default (checked on workerd).
		db.run("PRAGMA foreign_keys = ON");
		setInstanceStorage(fakeStorage(db));
	}
}

export default Database;
