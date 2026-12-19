// Cloudflare build of `smtp-transport.ts`. nodemailer needs Node's `net` and
// `tls`, which a Worker lacks, so this is a small SMTP client over
// `cloudflare:sockets`: implicit TLS (465), STARTTLS (587) or plain, AUTH
// PLAIN / LOGIN, one recipient, a text + HTML message. Errors carry the same
// `code`s nodemailer uses, so the admin page reports them the same way.
// Cloudflare blocks outbound port 25: use 465 or 587.
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import type { SmtpTransportFactory } from "./mailer.service.ts";

class SmtpError extends Error {
	constructor(
		message: string,
		readonly code: string,
		readonly responseCode?: number,
	) {
		super(message);
	}
}

interface Reply {
	code: number;
	lines: string[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class Connection {
	readonly #reader: ReadableStreamDefaultReader<Uint8Array>;
	readonly #writer: WritableStreamDefaultWriter<Uint8Array>;
	#buffer = "";

	constructor(
		public socket: Socket,
		readonly timeoutMs: number,
	) {
		this.#reader = socket.readable.getReader();
		this.#writer = socket.writable.getWriter();
	}

	release(): void {
		this.#reader.releaseLock();
		this.#writer.releaseLock();
	}

	async #line(): Promise<string> {
		for (;;) {
			const end = this.#buffer.indexOf("\r\n");
			if (end !== -1) {
				const line = this.#buffer.slice(0, end);
				this.#buffer = this.#buffer.slice(end + 2);
				return line;
			}
			// biome-ignore lint/performance/noAwaitInLoops: a reply arrives in order, chunk by chunk
			const chunk = await withTimeout(this.#reader.read(), this.timeoutMs);
			if (chunk.done) {
				throw new SmtpError("Connection closed by the server", "ECONNECTION");
			}
			this.#buffer += decoder.decode(chunk.value, { stream: true });
		}
	}

	async reply(): Promise<Reply> {
		const lines: string[] = [];
		for (;;) {
			// biome-ignore lint/performance/noAwaitInLoops: a multi-line reply is read line by line
			const line = await this.#line();
			lines.push(line.slice(4));
			if (line[3] !== "-") {
				return { code: Number(line.slice(0, 3)), lines };
			}
		}
	}

	async write(text: string): Promise<void> {
		await withTimeout(this.#writer.write(encoder.encode(text)), this.timeoutMs);
	}

	async command(text: string, expect: number[], code: string): Promise<Reply> {
		await this.write(`${text}\r\n`);
		const reply = await this.reply();
		if (!expect.includes(reply.code)) {
			const shown = text.startsWith("AUTH") ? "AUTH" : text.split(" ")[0];
			throw new SmtpError(
				`${shown} failed: ${reply.code} ${reply.lines.join(" ")}`,
				code,
				reply.code,
			);
		}
		return reply;
	}
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return Promise.race([
		work,
		new Promise<never>((_, reject) => {
			timer = setTimeout(
				() => reject(new SmtpError("SMTP timeout", "ETIMEDOUT")),
				ms,
			);
		}),
	]).finally(() => clearTimeout(timer));
}

function base64(text: string): string {
	const bytes = encoder.encode(text);
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
}

function wrap(text: string, width = 76): string {
	return text.match(new RegExp(`.{1,${width}}`, "g"))?.join("\r\n") ?? "";
}

/** RFC 2047 for a header value that isn't plain ASCII. */
function encodeHeader(value: string): string {
	return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${base64(value)}?=`;
}

/** `Name <a@b>` or `a@b` → `a@b`. */
function address(value: string): string {
	return (value.match(/<([^>]+)>/)?.[1] ?? value).trim();
}

function formatFrom(value: string): string {
	const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
	return match?.[1]
		? `${encodeHeader(match[1])} <${match[2]}>`
		: `<${address(value)}>`;
}

function buildMessage(mail: Mail): string {
	const boundary = `nuvio-${crypto.randomUUID()}`;
	const domain = address(mail.from).split("@")[1] ?? "localhost";
	const lines = [
		`From: ${formatFrom(mail.from)}`,
		`To: <${address(mail.to)}>`,
		`Subject: ${encodeHeader(mail.subject)}`,
		`Date: ${new Date().toUTCString()}`,
		`Message-ID: <${crypto.randomUUID()}@${domain}>`,
		"MIME-Version: 1.0",
		`Content-Type: multipart/alternative; boundary="${boundary}"`,
		"",
		`--${boundary}`,
		"Content-Type: text/plain; charset=utf-8",
		"Content-Transfer-Encoding: base64",
		"",
		wrap(base64(mail.text)),
		`--${boundary}`,
		"Content-Type: text/html; charset=utf-8",
		"Content-Transfer-Encoding: base64",
		"",
		wrap(base64(mail.html)),
		`--${boundary}--`,
		"",
	];
	// base64 bodies never start a line with "." : no dot-stuffing needed
	return lines.join("\r\n");
}

interface Mail {
	from: string;
	to: string;
	subject: string;
	text: string;
	html: string;
}

type Mode = "on" | "off" | "starttls";

async function open(
	host: string,
	port: number,
	mode: Mode,
	timeoutMs: number,
): Promise<Socket> {
	try {
		// Imported here, not at the top: SvelteKit loads server modules in
		// Node at build time to analyse routes, where this module doesn't exist.
		const { connect } = await import("cloudflare:sockets");
		const socket = connect(
			{ hostname: host, port },
			{ secureTransport: mode, allowHalfOpen: false },
		);
		await withTimeout(socket.opened, timeoutMs);
		return socket;
	} catch (error) {
		if (error instanceof SmtpError) {
			throw error;
		}
		throw new SmtpError(
			`Could not connect to ${host}:${port}: ${error instanceof Error ? error.message : String(error)}`,
			"ECONNECTION",
		);
	}
}

/** Upgrades with STARTTLS when offered (or required); returns the connection to keep using. */
async function upgrade(
	conn: Connection,
	ehlo: Reply,
	name: string,
	requireTLS: boolean,
): Promise<{ conn: Connection; ehlo: Reply }> {
	const offered = ehlo.lines.some((line) => /^STARTTLS\b/i.test(line));
	if (!offered) {
		if (requireTLS) {
			throw new SmtpError("The server does not offer STARTTLS", "ETLS");
		}
		return { conn, ehlo };
	}
	await conn.command("STARTTLS", [220], "ETLS");
	conn.release();
	const secured = new Connection(conn.socket.startTls(), conn.timeoutMs);
	return {
		conn: secured,
		ehlo: await secured.command(`EHLO ${name}`, [250], "EPROTOCOL"),
	};
}

async function authenticate(
	conn: Connection,
	ehlo: Reply,
	user: string,
	pass: string,
): Promise<void> {
	const methods =
		ehlo.lines
			.find((line) => /^AUTH\b/i.test(line))
			?.toUpperCase()
			.split(/[\s=]+/) ?? [];
	if (methods.includes("LOGIN") && !methods.includes("PLAIN")) {
		await conn.command("AUTH LOGIN", [334], "EAUTH");
		await conn.command(base64(user), [334], "EAUTH");
		await conn.command(base64(pass), [235], "EAUTH");
		return;
	}
	await conn.command(
		`AUTH PLAIN ${base64(`\0${user}\0${pass}`)}`,
		[235],
		"EAUTH",
	);
}

async function deliver(conn: Connection, mail: Mail): Promise<void> {
	await conn.command(`MAIL FROM:<${address(mail.from)}>`, [250], "EENVELOPE");
	await conn.command(`RCPT TO:<${address(mail.to)}>`, [250, 251], "EENVELOPE");
	await conn.command("DATA", [354], "EMESSAGE");
	await conn.write(`${buildMessage(mail)}\r\n.\r\n`);
	const accepted = await conn.reply();
	if (accepted.code !== 250) {
		throw new SmtpError(
			`Message rejected: ${accepted.code} ${accepted.lines.join(" ")}`,
			"EMESSAGE",
			accepted.code,
		);
	}
	await conn.write("QUIT\r\n").catch(() => undefined);
}

async function send(options: SMTPTransport.Options, mail: Mail): Promise<void> {
	const host = options.host ?? "localhost";
	const port = Number(options.port ?? (options.secure ? 465 : 587));
	const timeout = Number(options.socketTimeout ?? 20_000);
	const mode: Mode = options.secure
		? "on"
		: options.ignoreTLS
			? "off"
			: "starttls";
	const name = options.name ?? "nuvio-web";

	const socket = await open(
		host,
		port,
		mode,
		Number(options.connectionTimeout ?? 10_000),
	);
	let conn = new Connection(socket, timeout);
	try {
		const greeting = await withTimeout(
			conn.reply(),
			Number(options.greetingTimeout ?? 10_000),
		);
		if (greeting.code !== 220) {
			throw new SmtpError(`Unexpected greeting ${greeting.code}`, "EPROTOCOL");
		}
		let ehlo = await conn.command(`EHLO ${name}`, [250], "EPROTOCOL");
		if (mode === "starttls") {
			({ conn, ehlo } = await upgrade(
				conn,
				ehlo,
				name,
				options.requireTLS === true,
			));
		}
		const auth = options.auth as { user?: string; pass?: string } | undefined;
		if (auth?.user) {
			await authenticate(conn, ehlo, auth.user, auth.pass ?? "");
		}
		await deliver(conn, mail);
	} finally {
		await conn.socket.close().catch(() => undefined);
	}
}

export const createSmtpTransport: SmtpTransportFactory = (options) => ({
	sendMail: (mail) => send(options, mail),
});
