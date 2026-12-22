import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

const childMocks = vi.hoisted(() => ({
	spawn: vi.fn(),
	spawnSync: vi.fn(),
}));

const fetchMocks = vi.hoisted(() => ({
	safeFetch: vi.fn(),
	pinnedFetch: vi.fn(),
}));

vi.mock("node:child_process", () => ({
	spawn: childMocks.spawn,
	spawnSync: childMocks.spawnSync,
}));

vi.mock("./safe-fetch.ts", () => ({
	safeFetch: fetchMocks.safeFetch,
	pinnedFetch: fetchMocks.pinnedFetch,
}));

import {
	avcCodecString,
	buildFfmpegArgs,
	buildProbeInfo,
	formatFfmpegHeaders,
	openTranscodeStream,
	probeFfmpegBinaries,
	resolveServerTranscodeEnabled,
	transcodeStore,
} from "./transcode.ts";

function fakeChildProcess() {
	const proc = new EventEmitter() as EventEmitter & {
		stdout: EventEmitter & {
			pause: ReturnType<typeof vi.fn>;
			resume: ReturnType<typeof vi.fn>;
		};
		stderr: EventEmitter;
		kill: ReturnType<typeof vi.fn>;
	};
	proc.stdout = Object.assign(new EventEmitter(), {
		pause: vi.fn(),
		resume: vi.fn(),
	});
	proc.stderr = new EventEmitter();
	proc.kill = vi.fn();
	return proc;
}

describe("avcCodecString", () => {
	it("maps H.264 profile and level to an MSE codec string", () => {
		expect(avcCodecString("High", 40)).toBe("avc1.640028");
		expect(avcCodecString("Main", 31)).toBe("avc1.4d401f");
		expect(avcCodecString("Baseline", 30)).toBe("avc1.42c01e");
		expect(avcCodecString("Constrained Baseline", 30)).toBe("avc1.42e01e");
		expect(avcCodecString(undefined, undefined)).toBe("avc1.640028");
	});
});

describe("formatFfmpegHeaders", () => {
	it("returns null when empty and CRLF lines otherwise", () => {
		expect(formatFfmpegHeaders(undefined)).toBeNull();
		expect(formatFfmpegHeaders({})).toBeNull();
		expect(
			formatFfmpegHeaders({ "user-agent": "Nuvio", referer: "https://a.test" }),
		).toBe("user-agent: Nuvio\r\nreferer: https://a.test\r\n");
	});
});

describe("buildProbeInfo", () => {
	it("copies H.264 video and transcodes AC-3 audio to stereo AAC", () => {
		const info = buildProbeInfo({
			format: { duration: "5018.048" },
			streams: [
				{
					index: 0,
					codec_type: "video",
					codec_name: "h264",
					profile: "High",
					level: 40,
					pix_fmt: "yuv420p",
				},
				{
					index: 1,
					codec_type: "audio",
					codec_name: "ac3",
					channels: 6,
					tags: { language: "eng", title: "Dolby Digital" },
				},
			],
		});
		expect(info).toEqual({
			duration: 5018.048,
			videoStreamIndex: 0,
			canCopyVideo: true,
			videoCodec: "avc1.640028",
			mime: 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
			audioTracks: [
				{
					id: 0,
					streamIndex: 1,
					label: "Dolby Digital",
					language: "eng",
					original: false,
					codec: "ac3",
					channels: 6,
					copy: false,
				},
			],
		});
	});

	it("transcodes Xvid/MPEG-4 video and copies stereo AAC audio", () => {
		const info = buildProbeInfo({
			format: { duration: "4156.96" },
			streams: [
				{
					index: 0,
					codec_type: "video",
					codec_name: "mpeg4",
					pix_fmt: "yuv420p",
				},
				{
					index: 1,
					codec_type: "audio",
					codec_name: "aac",
					channels: 2,
				},
			],
		});
		expect(info?.canCopyVideo).toBe(false);
		expect(info?.videoCodec).toBe("avc1.640029");
		expect(info?.audioTracks[0]?.copy).toBe(true);
	});

	it("skips attached cover-art streams, returns null without video, and handles forceVideoTranscode", () => {
		expect(buildProbeInfo({ streams: [] })).toBeNull();
		const info = buildProbeInfo(
			{
				format: { duration: "120" },
				streams: [
					{
						index: 0,
						codec_type: "video",
						codec_name: "mjpeg",
						disposition: { attached_pic: 1 },
					},
					{
						index: 1,
						codec_type: "video",
						codec_name: "h264",
						pix_fmt: "yuv420p",
					},
				],
			},
			{ forceVideoTranscode: true, trackFallback: (n) => `Audio ${n}` },
		);
		expect(info?.videoStreamIndex).toBe(1);
		expect(info?.canCopyVideo).toBe(false);
		expect(info?.mime).toBe('video/mp4; codecs="avc1.640029"');
	});
});

describe("buildFfmpegArgs", () => {
	it("includes -ss before -i and fragmented MP4 flags", () => {
		const info = buildProbeInfo({
			format: { duration: "100" },
			streams: [
				{
					index: 0,
					codec_type: "video",
					codec_name: "h264",
					pix_fmt: "yuv420p",
				},
				{ index: 1, codec_type: "audio", codec_name: "ac3", channels: 6 },
			],
		});
		if (!info) {
			throw new Error("expected probe info");
		}
		const args = buildFfmpegArgs({
			url: "https://example.test/video.mkv",
			headers: { referer: "https://example.test" },
			info,
			audioIndex: 0,
			start: 120.5,
		});
		const ssIdx = args.indexOf("-ss");
		const iIdx = args.indexOf("-i");
		expect(ssIdx).toBeGreaterThan(-1);
		expect(ssIdx).toBeLessThan(iIdx);
		expect(args[ssIdx + 1]).toBe("120.500");
		expect(args).toContain("-headers");
		expect(args).toContain("-c:v");
		expect(args).toContain("copy");
		expect(args).toContain("-c:a");
		expect(args).toContain("aac");
		expect(args).toContain("frag_keyframe+empty_moov+default_base_moof");
	});
});

describe("probeFfmpegBinaries & resolveServerTranscodeEnabled", () => {
	it("probes and caches ffmpeg/ffprobe availability", () => {
		childMocks.spawnSync.mockReturnValue({ status: 0 });
		expect(probeFfmpegBinaries(true)).toBe(true);
		expect(probeFfmpegBinaries(false)).toBe(true);

		childMocks.spawnSync.mockReturnValueOnce({ status: 1 });
		expect(probeFfmpegBinaries(true)).toBe(false);
	});

	it("stays disabled when /admin setting is false even if ffmpeg exists", () => {
		const warn = vi.fn();
		const hasBinaries = vi.fn(() => true);
		expect(resolveServerTranscodeEnabled(false, { warn }, hasBinaries)).toBe(
			false,
		);
		expect(hasBinaries).not.toHaveBeenCalled();
		expect(warn).not.toHaveBeenCalled();
	});

	it("warns and disables transcoding when enabled without ffmpeg/ffprobe on PATH", () => {
		const warn = vi.fn();
		expect(resolveServerTranscodeEnabled(true, { warn }, () => false)).toBe(
			false,
		);
		expect(warn).toHaveBeenCalledOnce();
	});

	it("enables transcoding when /admin setting is true and binaries exist", () => {
		const warn = vi.fn();
		expect(resolveServerTranscodeEnabled(true, { warn }, () => true)).toBe(
			true,
		);
		expect(warn).not.toHaveBeenCalled();
	});
});

describe("transcodeStore & openTranscodeStream", () => {
	it("creates, looks up, and deletes transcode sessions", async () => {
		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 206 }),
		);
		const probeChild = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				probeChild.stdout.emit(
					"data",
					Buffer.from(
						JSON.stringify({
							format: { duration: "90" },
							streams: [
								{ index: 0, codec_type: "video", codec_name: "hevc" },
								{
									index: 1,
									codec_type: "audio",
									codec_name: "aac",
									channels: 2,
								},
							],
						}),
					),
				);
				probeChild.emit("close", 0);
			}, 0);
			return probeChild;
		});

		const session = await transcodeStore.create({
			accountKey: "acct-1",
			url: "https://media.test/movie.mkv",
			headers: { "user-agent": "Nuvio" },
			trackFallback: (n) => `Track ${n}`,
		});
		expect(transcodeStore.get(session.id, "acct-1")?.id).toBe(session.id);
		expect(transcodeStore.get(session.id, "other")).toBeNull();
		expect(transcodeStore.delete(session.id, "other")).toBe(false);

		const streamChild = fakeChildProcess();
		childMocks.spawn.mockReturnValueOnce(streamChild);
		const onError = vi.fn();
		const body = openTranscodeStream(session, {
			start: 5,
			audioIndex: 0,
			onError,
		});
		const reader = body.getReader();
		streamChild.stdout.emit("data", Buffer.from([1, 2, 3]));
		expect((await reader.read()).value).toEqual(new Uint8Array([1, 2, 3]));
		streamChild.stderr.emit("data", Buffer.from("bad stream"));
		streamChild.emit("close", 1);
		expect(onError).toHaveBeenCalledWith("bad stream");
		streamChild.stdout.emit("end");
		expect((await reader.read()).done).toBe(true);

		expect(transcodeStore.delete(session.id, "acct-1")).toBe(true);
	});

	it("rejects failed upstream responses, ffprobe errors, and cancellations", async () => {
		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 404 }),
		);
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/missing.mkv",
			}),
		).rejects.toThrow("Upstream returned 404");

		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const badProbe = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				badProbe.stderr.emit("data", Buffer.from("ffprobe failed"));
				badProbe.emit("close", 1);
			}, 0);
			return badProbe;
		});
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/bad.mkv",
			}),
		).rejects.toThrow("ffprobe failed");

		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const emptyProbe = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				emptyProbe.stdout.emit(
					"data",
					Buffer.from(JSON.stringify({ streams: [] })),
				);
				emptyProbe.emit("close", 0);
			}, 0);
			return emptyProbe;
		});
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/audio-only.mp3",
			}),
		).rejects.toThrow("no playable video stream");

		// Stream cancel / error kills active ffmpeg child
		const dummySession = {
			id: "s-cancel",
			accountKey: "acct-1",
			url: "https://media.test/movie.mkv",
			info: {
				duration: 10,
				videoStreamIndex: 0,
				canCopyVideo: false,
				videoCodec: "avc1.640029",
				mime: 'video/mp4; codecs="avc1.640029"',
				audioTracks: [],
			},
			createdAt: Date.now(),
			lastUsedAt: Date.now(),
			activeProcesses: new Set(),
		};
		const ffChild = fakeChildProcess();
		childMocks.spawn.mockReturnValueOnce(ffChild);
		const onErr = vi.fn();
		const stream = openTranscodeStream(dummySession as never, {
			start: 0,
			audioIndex: 0,
			onError: onErr,
		});
		await stream.cancel();
		expect(ffChild.kill).toHaveBeenCalledWith("SIGKILL");

		const ffErrChild = fakeChildProcess();
		childMocks.spawn.mockReturnValueOnce(ffErrChild);
		const errStream = openTranscodeStream(dummySession as never, {
			start: 0,
			audioIndex: 0,
			onError: onErr,
		});
		ffErrChild.emit("error", new Error("spawn ENOENT"));
		expect(onErr).toHaveBeenCalledWith("spawn ENOENT");
		await errStream.cancel().catch(() => undefined);

		// Invalid ffprobe JSON, spawn error, and AbortSignal cancellation
		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const invalidJsonChild = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				invalidJsonChild.stdout.emit("data", Buffer.from("{bad"));
				invalidJsonChild.emit("close", 0);
			}, 0);
			return invalidJsonChild;
		});
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/bad-json.mkv",
			}),
		).rejects.toThrow();

		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const errEventChild = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				errEventChild.emit("error", new Error("ffprobe spawn fail"));
			}, 0);
			return errEventChild;
		});
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/spawn-err.mkv",
			}),
		).rejects.toThrow("ffprobe spawn fail");

		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const abortChild = fakeChildProcess();
		const ac = new AbortController();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => ac.abort(), 0);
			return abortChild;
		});
		await expect(
			transcodeStore.create({
				accountKey: "acct-1",
				url: "https://media.test/abort.mkv",
				signal: ac.signal,
			}),
		).rejects.toThrow("ffprobe aborted");

		// Stream abort, active process replacement, and expiry pruning
		const prevChild = fakeChildProcess();
		(dummySession.activeProcesses as Set<unknown>).add(prevChild);
		const streamAc = new AbortController();
		const nextChild = fakeChildProcess();
		childMocks.spawn.mockReturnValueOnce(nextChild);
		const abortStream = openTranscodeStream(dummySession as never, {
			start: 0,
			audioIndex: 0,
			signal: streamAc.signal,
		});
		expect(prevChild.kill).toHaveBeenCalledWith("SIGKILL");
		streamAc.abort();
		expect(nextChild.kill).toHaveBeenCalledWith("SIGKILL");
		await abortStream.cancel().catch(() => undefined);

		// Create one live session then prune expired sessions
		fetchMocks.safeFetch.mockResolvedValueOnce(
			new Response(null, { status: 200 }),
		);
		const liveProbe = fakeChildProcess();
		childMocks.spawn.mockImplementationOnce(() => {
			setTimeout(() => {
				liveProbe.stdout.emit(
					"data",
					Buffer.from(
						JSON.stringify({
							streams: [{ index: 0, codec_type: "video", codec_name: "h264" }],
						}),
					),
				);
				liveProbe.emit("close", 0);
			}, 0);
			return liveProbe;
		});
		const liveSess = await transcodeStore.create({
			accountKey: "acct-prune",
			url: "https://media.test/live.mkv",
		});
		transcodeStore.prune(Date.now() + 7 * 60 * 60 * 1000);
		expect(transcodeStore.get(liveSess.id, "acct-prune")).toBeNull();
	});

	it("handles ffprobe timeouts, backpressure pause/resume, kill errors, and session cap eviction", async () => {
		// Timeout + double-settle guard (lines 328, 351-352)
		vi.useFakeTimers();
		try {
			fetchMocks.safeFetch.mockResolvedValueOnce(
				new Response(null, { status: 200 }),
			);
			const hangChild = fakeChildProcess();
			childMocks.spawn.mockReturnValueOnce(hangChild);
			const pending = transcodeStore.create({
				accountKey: "acct-timeout",
				url: "https://media.test/hang.mkv",
			});
			const expectation = expect(pending).rejects.toThrow("ffprobe timed out");
			await vi.advanceTimersByTimeAsync(15_001);
			hangChild.emit("close", 1);
			await expectation;
		} finally {
			vi.useRealTimers();
		}

		// Stream backpressure: filling queue pauses stdout; pull() resumes it; delete() tolerates kill errors
		const session = {
			id: "s-bp",
			accountKey: "acct-bp",
			url: "https://media.test/bp.mkv",
			info: {
				duration: 10,
				videoStreamIndex: 0,
				canCopyVideo: false,
				videoCodec: "avc1.640029",
				mime: 'video/mp4; codecs="avc1.640029"',
				audioTracks: [],
			},
			createdAt: Date.now(),
			lastUsedAt: Date.now(),
			activeProcesses: new Set([
				{
					kill: () => {
						throw new Error("ESRCH");
					},
				} as never,
			]),
		};
		const bpChild = fakeChildProcess();
		childMocks.spawn.mockReturnValueOnce(bpChild);
		const bpStream = openTranscodeStream(session as never, {
			start: 0,
			audioIndex: 0,
		});
		bpChild.stdout.emit("data", Buffer.from("chunk-1"));
		bpChild.stdout.emit("data", Buffer.from("chunk-2"));
		expect(bpChild.stdout.pause).toHaveBeenCalled();

		const reader = bpStream.getReader();
		expect((await reader.read()).value).toBeDefined();
		expect((await reader.read()).value).toBeDefined();
		expect(bpChild.stdout.resume).toHaveBeenCalled();
		await reader.cancel();

		// Creating 33 sessions triggers MAX_SESSIONS eviction in prune()
		const createdIds: string[] = [];
		for (let i = 0; i < 33; i++) {
			fetchMocks.safeFetch.mockResolvedValueOnce(
				new Response(null, { status: 200 }),
			);
			const probe = fakeChildProcess();
			childMocks.spawn.mockImplementationOnce(() => {
				setTimeout(() => {
					probe.stdout.emit(
						"data",
						Buffer.from(
							JSON.stringify({
								streams: [
									{ index: 0, codec_type: "video", codec_name: "h264" },
								],
							}),
						),
					);
					probe.emit("close", 0);
				}, 0);
				return probe;
			});
			const s = await transcodeStore.create({
				accountKey: "acct-cap",
				url: `https://media.test/cap-${i}.mkv`,
			});
			createdIds.push(s.id);
		}
		expect(transcodeStore.get(createdIds[0] ?? "", "acct-cap")).toBeNull();
		for (const id of createdIds) {
			const entry = transcodeStore.get(id, "acct-cap");
			if (entry) {
				entry.activeProcesses.add({
					kill: () => {
						throw new Error("already exited");
					},
				} as never);
			}
			transcodeStore.delete(id, "acct-cap");
		}
	});
});
