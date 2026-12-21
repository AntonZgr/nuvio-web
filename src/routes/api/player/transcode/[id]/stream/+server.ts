import { error } from "@sveltejs/kit";
import { m } from "#lib/i18n/index.js";
import { openTranscodeStream, transcodeStore } from "#lib/server/transcode.js";
import { LOGGER, SERVER_TRANSCODE } from "#lib/services/index.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ params, url, request, locals }) => {
	if (!locals.services.get(SERVER_TRANSCODE)) {
		error(404, m.error_not_found());
	}
	if (!locals.session) {
		error(401, m.error_download_sign_in());
	}

	const session = transcodeStore.get(params.id, locals.session.accountKey);
	if (!session) {
		error(404, "Transcode session not found");
	}

	const rawStart = Number(url.searchParams.get("start") ?? "0");
	const start = Number.isFinite(rawStart) && rawStart > 0 ? rawStart : 0;
	const rawAudio = Number(url.searchParams.get("audio") ?? "0");
	const audioIndex = Number.isInteger(rawAudio) && rawAudio >= 0 ? rawAudio : 0;

	const logger = locals.services.get(LOGGER);
	const body = openTranscodeStream(session, {
		start,
		audioIndex,
		signal: request.signal,
		onError: (message) => {
			logger.warn("ffmpeg transcode error", {
				sessionId: session.id,
				error: message,
			});
		},
	});

	return new Response(body, {
		status: 200,
		headers: {
			"content-type": "video/mp4",
			"cache-control": "no-store",
			"x-content-type-options": "nosniff",
		},
	});
};
