import type { ProgressInput, ProgressRecord } from "./types.ts";
import { progressKeyFor } from "./types.ts";

/** Show identity: a series' video id without its episode suffix; anything
 *  else the content id itself. Two rows of the same show share it even
 *  when their ids come from different provider namespaces. */
function showKeyOf(record: {
	contentId: string;
	contentType?: string;
	videoId?: string | null;
}): string {
	const vid = record.videoId ?? "";
	const show =
		record.contentType === "series" && vid.includes(":")
			? vid.slice(0, vid.lastIndexOf(":"))
			: vid || record.contentId;
	return `${record.contentType ?? ""}:${show}`;
}

/** The profile's newest existing record for the same show, or the write's
 *  own id when nothing matches. */
function mergeTarget(
	input: ProgressInput,
	progress: Map<string, ProgressRecord>,
): string {
	const want = showKeyOf(input);
	let best = input.contentId;
	let bestAt = -1;
	for (const existing of progress.values()) {
		if (existing.contentId === input.contentId) {
			continue;
		}
		if (showKeyOf(existing) !== want) {
			continue;
		}
		if (existing.lastWatched > bestAt) {
			bestAt = existing.lastWatched;
			best = existing.contentId;
		}
	}
	return best;
}

/** Fold progress writes onto the profile's existing rows. Playback can
 *  reach a title under another provider's id namespace (e.g. kitsu where
 *  the profile already tracks it as mal), so each write is mapped onto
 *  the newest same-show record instead of minting a duplicate progress
 *  row. The result is keyed by progressKey, so a duplicate episode in
 *  `inputs` collapses to its last entry. */
export function collapseByShow(
	inputs: readonly ProgressInput[],
	progress: Map<string, ProgressRecord>,
	now: number,
): Record<string, ProgressRecord> {
	const touched: Record<string, ProgressRecord> = {};
	for (const input of inputs) {
		const contentId = mergeTarget(input, progress);
		const progressKey = progressKeyFor(contentId, input.season, input.episode);
		touched[progressKey] = {
			...input,
			contentId,
			progressKey,
			lastWatched: now,
		};
	}
	return touched;
}
