/** Seconds of continuous movement that count as playback. */
const PLAYING_AFTER = 0.5;

/**
 * Fed each new playhead position, says when it has moved on its own for long
 * enough to be playing. A jump (a seek) or a tick not `watching` starts over.
 */
export function createPlayheadWatch() {
	let lastTime = 0;
	let advanced = 0;
	return (time: number, watching: boolean): boolean => {
		const step = time - lastTime;
		lastTime = time;
		advanced =
			watching && step > 0 && step < PLAYING_AFTER ? advanced + step : 0;
		return advanced >= PLAYING_AFTER;
	};
}
