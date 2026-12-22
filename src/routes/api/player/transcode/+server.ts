import { error, json } from "@sveltejs/kit";
import { httpUrlOrNull } from "#lib/core/url.js";
import { m } from "#lib/i18n/index.js";
import { transcodeStore } from "#lib/server/transcode.js";
import { LOGGER, SERVER_TRANSCODE } from "#lib/services/index.js";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.services.get(SERVER_TRANSCODE)) {
		error(404, m.error_not_found());
	}
	if (!locals.session) {
		error(401, m.error_download_sign_in());
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, "Invalid request body");
	}
	if (typeof body !== "object" || body === null) {
		error(400, "Invalid request body");
	}

	const payload = body as {
		url?: unknown;
		headers?: unknown;
		forceVideoTranscode?: unknown;
		forceAudioTranscode?: unknown;
	};
	const target = httpUrlOrNull(
		typeof payload.url === "string" ? payload.url : null,
	);
	if (!target) {
		error(400, m.error_download_source_url());
	}

	try {
		const session = await transcodeStore.create({
			accountKey: locals.session.accountKey,
			url: target,
			headers: payload.headers,
			forceVideoTranscode: payload.forceVideoTranscode === true,
			forceAudioTranscode: payload.forceAudioTranscode === true,
			trackFallback: (number) => m.player_audio_track_fallback({ number }),
			signal: request.signal,
		});
		return json({
			sessionId: session.id,
			duration: session.info.duration,
			mime: session.info.mime,
			videoCodec: session.info.videoCodec,
			canCopyVideo: session.info.canCopyVideo,
			audioTracks: session.info.audioTracks,
		});
	} catch (cause) {
		locals.services.get(LOGGER).warn("transcode probe failed", {
			origin: new URL(target).origin,
			error: cause instanceof Error ? cause.message : String(cause),
		});
		error(502, m.error_download_source_refused());
	}
};
