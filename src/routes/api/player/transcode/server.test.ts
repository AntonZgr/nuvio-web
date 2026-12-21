import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	create: vi.fn(),
	delete: vi.fn(),
	get: vi.fn(),
	openTranscodeStream: vi.fn(),
}));

vi.mock("@sveltejs/kit", () => ({
	error: (status: number, message: string) => {
		throw Object.assign(new Error(message), { status });
	},
	json: (data: unknown) => Response.json(data),
}));

vi.mock("#lib/server/transcode.js", () => ({
	transcodeStore: {
		create: mocks.create,
		delete: mocks.delete,
		get: mocks.get,
	},
	openTranscodeStream: mocks.openTranscodeStream,
}));

import { Container, LOGGER, SERVER_TRANSCODE } from "#lib/services/index.js";
import { POST } from "./+server.ts";
import { DELETE } from "./[id]/+server.ts";
import { GET } from "./[id]/stream/+server.ts";

function localsWith(
	enabled: boolean,
	session: { accountKey: string } | null = { accountKey: "account-1" },
) {
	const logger = {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
	return {
		services: new Container("test")
			.provide(SERVER_TRANSCODE, enabled)
			.provide(LOGGER, logger as never),
		session,
		logger,
	};
}

describe("player transcode endpoints when server transcoding is disabled", () => {
	it("returns 404 from POST /api/player/transcode", async () => {
		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: JSON.stringify({ url: "https://example.test/video.mkv" }),
				}),
				locals: localsWith(false),
			} as never),
		).rejects.toMatchObject({ status: 404 });
	});

	it("returns 404 from DELETE /api/player/transcode/[id]", () => {
		expect(() =>
			DELETE({
				params: { id: "session-1" },
				locals: localsWith(false),
			} as never),
		).toThrow(expect.objectContaining({ status: 404 }));
	});

	it("returns 404 from GET /api/player/transcode/[id]/stream", () => {
		expect(() =>
			GET({
				params: { id: "session-1" },
				url: new URL("http://localhost/api/player/transcode/session-1/stream"),
				request: new Request(
					"http://localhost/api/player/transcode/session-1/stream",
				),
				locals: localsWith(false),
			} as never),
		).toThrow(expect.objectContaining({ status: 404 }));
	});
});

describe("player transcode endpoints when server transcoding is enabled", () => {
	it("rejects unauthenticated requests with 401 across all endpoints", async () => {
		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: "{}",
				}),
				locals: localsWith(true, null),
			} as never),
		).rejects.toMatchObject({ status: 401 });

		expect(() =>
			DELETE({
				params: { id: "session-1" },
				locals: localsWith(true, null),
			} as never),
		).toThrow(expect.objectContaining({ status: 401 }));

		expect(() =>
			GET({
				params: { id: "session-1" },
				url: new URL("http://localhost/api/player/transcode/session-1/stream"),
				request: new Request(
					"http://localhost/api/player/transcode/session-1/stream",
				),
				locals: localsWith(true, null),
			} as never),
		).toThrow(expect.objectContaining({ status: 401 }));
	});

	it("validates request body and target URL in POST /api/player/transcode", async () => {
		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: "not-json",
				}),
				locals: localsWith(true),
			} as never),
		).rejects.toMatchObject({ status: 400 });

		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: "null",
				}),
				locals: localsWith(true),
			} as never),
		).rejects.toMatchObject({ status: 400 });

		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: JSON.stringify({ url: "ftp://bad.example/file.mkv" }),
				}),
				locals: localsWith(true),
			} as never),
		).rejects.toMatchObject({ status: 400 });
	});

	it("creates a transcode session and maps probe errors to 502", async () => {
		mocks.create.mockImplementationOnce(
			async (input: { trackFallback?: (n: number) => string }) => {
				expect(input.trackFallback?.(1)).toBeTruthy();
				return {
					id: "sess-1",
					info: {
						duration: 120,
						mime: "video/mp4",
						videoCodec: "hevc",
						canCopyVideo: false,
						audioTracks: [{ index: 0, label: "English" }],
					},
				};
			},
		);

		const res = await POST({
			request: new Request("http://localhost/api/player/transcode", {
				method: "POST",
				body: JSON.stringify({
					url: "https://example.test/video.mkv",
					forceVideoTranscode: true,
				}),
			}),
			locals: localsWith(true),
		} as never);
		expect(await res.json()).toEqual({
			sessionId: "sess-1",
			duration: 120,
			mime: "video/mp4",
			videoCodec: "hevc",
			canCopyVideo: false,
			audioTracks: [{ index: 0, label: "English" }],
		});

		const locals = localsWith(true);
		mocks.create.mockRejectedValueOnce(new Error("Upstream 404"));
		await expect(
			POST({
				request: new Request("http://localhost/api/player/transcode", {
					method: "POST",
					body: JSON.stringify({ url: "https://example.test/missing.mkv" }),
				}),
				locals,
			} as never),
		).rejects.toMatchObject({ status: 502 });
		expect(locals.logger.warn).toHaveBeenCalled();
	});

	it("deletes sessions and streams video responses with ffmpeg error logging", async () => {
		const delRes = await DELETE({
			params: { id: "sess-1" },
			locals: localsWith(true),
		} as never);
		expect(mocks.delete).toHaveBeenCalledWith("sess-1", "account-1");
		expect(await delRes.json()).toEqual({ ok: true });

		mocks.get.mockReturnValueOnce(null);
		expect(() =>
			GET({
				params: { id: "missing" },
				url: new URL("http://localhost/api/player/transcode/missing/stream"),
				request: new Request(
					"http://localhost/api/player/transcode/missing/stream",
				),
				locals: localsWith(true),
			} as never),
		).toThrow(expect.objectContaining({ status: 404 }));

		const locals = localsWith(true);
		const stream = new ReadableStream();
		mocks.get.mockReturnValueOnce({ id: "sess-1" });
		mocks.openTranscodeStream.mockImplementationOnce(
			(_sess: unknown, opts: { onError: (msg: string) => void }) => {
				opts.onError("decoder exited");
				return stream;
			},
		);
		const getRes = await GET({
			params: { id: "sess-1" },
			url: new URL(
				"http://localhost/api/player/transcode/sess-1/stream?start=12.5&audio=1",
			),
			request: new Request(
				"http://localhost/api/player/transcode/sess-1/stream?start=12.5&audio=1",
			),
			locals,
		} as never);
		expect(getRes.status).toBe(200);
		expect(getRes.headers.get("content-type")).toBe("video/mp4");
		expect(locals.logger.warn).toHaveBeenCalledWith("ffmpeg transcode error", {
			sessionId: "sess-1",
			error: "decoder exited",
		});
	});
});
