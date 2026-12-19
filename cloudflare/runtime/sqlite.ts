/**
 * Stands in for `bun:sqlite` in the Cloudflare build (aliased in
 * `cloudflare/vite.ts`). It runs the app's queries on the SQLite database of
 * the single `NuvioInstance` Durable Object, through `ctx.storage.sql`, which
 * is synchronous like `bun:sqlite`: the stores keep their code unchanged.
 *
 * Only the part of the `bun:sqlite` API the app uses is here: `query()` with
 * `all` / `get` / `run` / `values`, `run()`, `transaction()` and `close()`.
 * Named parameters (`$name`, `:name`, `@name`) are rewritten to positional
 * ones, since `sql.exec` only binds by position.
 */
import { instanceStorage } from "./state.ts";

type Binding =
	| string
	| number
	| bigint
	| boolean
	| null
	| undefined
	| Uint8Array
	| ArrayBuffer;
type SqlValue = string | number | null | ArrayBuffer;
type Params = Binding[] | [Record<string, Binding>] | [Binding[]];

export interface Changes {
	changes: number;
	lastInsertRowid: number;
}

/**
 * PRAGMAs a Durable Object refuses, or that mean nothing there: skipped.
 * (Durable Objects enforce foreign keys already.)
 */
const IGNORED_PRAGMA =
	/^\s*PRAGMA\s+(journal_mode|synchronous|busy_timeout|wal_autocheckpoint|foreign_keys)\b[^;]*;?\s*$/i;

function toSql(value: Binding): SqlValue {
	if (value === undefined || value === null) {
		return null;
	}
	if (typeof value === "boolean") {
		return value ? 1 : 0;
	}
	if (typeof value === "bigint") {
		return Number(value);
	}
	if (value instanceof Uint8Array) {
		return value.buffer.slice(
			value.byteOffset,
			value.byteOffset + value.byteLength,
		) as ArrayBuffer;
	}
	return value as SqlValue;
}

interface Compiled {
	sql: string;
	/** Positional values, in the order the rewritten `?`s appear. */
	bind: (params: Params) => SqlValue[];
}

const compiled = new Map<string, Compiled>();

/**
 * What the rewrite has to step over (string literals, quoted identifiers,
 * comments) and what it rewrites (a named parameter). A doubled quote inside
 * a literal is part of it.
 */
const TOKEN =
	/'(?:[^']|'')*'?|"(?:[^"]|"")*"?|`[^`]*`?|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|[$:@][A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Rewrites `$name` / `:name` / `@name` to `?`, skipping string literals,
 * quoted identifiers and comments. A query without named parameters is
 * passed through as is (numbered `?1` included: SQLite resolves those).
 */
export function compile(sql: string): Compiled {
	const cached = compiled.get(sql);
	if (cached) {
		return cached;
	}
	const names: string[] = [];
	const out = sql.replace(TOKEN, (token) => {
		if (!/^[$:@]/.test(token)) {
			return token;
		}
		names.push(token.slice(1));
		return "?";
	});

	const result: Compiled =
		names.length === 0
			? {
					sql,
					bind: (params) => {
						const list =
							params.length === 1 && Array.isArray(params[0])
								? params[0]
								: params;
						return (list as Binding[]).map(toSql);
					},
				}
			: {
					sql: out,
					bind: (params) => {
						const object = (params[0] ?? {}) as Record<string, Binding>;
						return names.map((name) => {
							for (const key of [`$${name}`, `:${name}`, `@${name}`, name]) {
								if (key in object) {
									return toSql(object[key]);
								}
							}
							return null;
						});
					},
				};
	compiled.set(sql, result);
	return result;
}

function sql(): SqlStorage {
	return instanceStorage().sql;
}

function exec(
	query: string,
	params: Params,
): SqlStorageCursor<Record<string, SqlStorageValue>> {
	const { sql: text, bind } = compile(query);
	return sql().exec(text, ...bind(params));
}

export class Statement<ReturnType = unknown, _ParamsType = unknown> {
	constructor(readonly sql: string) {}

	all(...params: Params): ReturnType[] {
		return exec(this.sql, params).toArray() as ReturnType[];
	}

	get(...params: Params): ReturnType | null {
		const cursor = exec(this.sql, params);
		const first = cursor.next();
		// drain so the statement is finished before the next one runs
		for (const _ of cursor) {
			// nothing
		}
		return first.done ? null : (first.value as ReturnType);
	}

	values(...params: Params): SqlValue[][] {
		return Array.from(exec(this.sql, params).raw()) as SqlValue[][];
	}

	run(...params: Params): Changes {
		exec(this.sql, params).toArray();
		return lastChanges();
	}

	finalize(): void {
		// nothing held: each call runs its own `exec`
	}
}

function lastChanges(): Changes {
	const row = sql()
		.exec("SELECT changes() AS c, last_insert_rowid() AS r")
		.one() as {
		c: number;
		r: number;
	};
	return { changes: row.c, lastInsertRowid: row.r };
}

let transactionDepth = 0;

type Transaction<A extends unknown[], R> = ((...args: A) => R) & {
	deferred: (...args: A) => R;
	immediate: (...args: A) => R;
	exclusive: (...args: A) => R;
};

export class Database {
	readonly filename: string;

	constructor(filename = ":instance:", _options?: unknown) {
		this.filename = filename;
	}

	query<ReturnType = unknown, ParamsType = unknown>(
		query: string,
	): Statement<ReturnType, ParamsType> {
		return new Statement<ReturnType, ParamsType>(query);
	}

	prepare<ReturnType = unknown, ParamsType = unknown>(
		query: string,
	): Statement<ReturnType, ParamsType> {
		return this.query<ReturnType, ParamsType>(query);
	}

	run(query: string, ...params: Params): Changes {
		if (IGNORED_PRAGMA.test(query)) {
			return { changes: 0, lastInsertRowid: 0 };
		}
		exec(query, params).toArray();
		return lastChanges();
	}

	exec(query: string, ...params: Params): Changes {
		return this.run(query, ...params);
	}

	/**
	 * Like `bun:sqlite`: returns a function that runs `fn` in a transaction.
	 * Durable Objects refuse `BEGIN`/`COMMIT`, so it goes through
	 * `transactionSync`; a nested call joins the outer transaction.
	 */
	transaction<A extends unknown[], R>(
		fn: (...args: A) => R,
	): Transaction<A, R> {
		const run = (...args: A): R => {
			if (transactionDepth > 0) {
				return fn(...args);
			}
			transactionDepth++;
			try {
				return instanceStorage().transactionSync(() => fn(...args));
			} finally {
				transactionDepth--;
			}
		};
		return Object.assign(run, {
			deferred: run,
			immediate: run,
			exclusive: run,
		});
	}

	close(): void {
		// the Durable Object owns the database
	}
}

export default Database;
