// The process spawner `transcode.ts` runs ffmpeg / ffprobe with. The
// Cloudflare build swaps in `child-process.cloudflare.ts` (see
// `cloudflare/vite.ts`): a Worker can't start processes, so the probe reports
// no binaries and server-side transcoding stays off.
export { spawn, spawnSync } from "node:child_process";
