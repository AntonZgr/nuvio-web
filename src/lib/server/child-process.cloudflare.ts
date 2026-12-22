// Cloudflare build of `child-process.ts`. A Worker has no processes and no
// ffmpeg, so `spawnSync` reports the binary as missing (the probe in
// `transcode.ts` then keeps server-side transcoding disabled) and `spawn`,
// unreachable behind that gate, throws.
import type {
	spawn as nodeSpawn,
	spawnSync as nodeSpawnSync,
} from "node:child_process";

const unavailable = () =>
	new Error("Processes can't be started on Cloudflare Workers");

export const spawnSync = ((command: string) => ({
	pid: 0,
	output: [],
	stdout: null,
	stderr: null,
	status: null,
	signal: null,
	error: Object.assign(unavailable(), { code: "ENOENT", path: command }),
})) as unknown as typeof nodeSpawnSync;

export const spawn = (() => {
	throw unavailable();
}) as unknown as typeof nodeSpawn;
