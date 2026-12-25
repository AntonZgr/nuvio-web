import { describe, expect, it } from "vitest";
import { createPlayheadWatch } from "./playhead-watch.ts";

function setup() {
	const isPlaying = createPlayheadWatch();
	let time = 100;
	isPlaying(time, false);
	const jump = (to: number, watching = true) => {
		time = to;
		return isPlaying(time, watching);
	};
	const play = (ticks: number, watching = true) => {
		let playing = false;
		for (let tick = 0; tick < ticks; tick++) {
			playing = jump(time + 0.1, watching);
		}
		return playing;
	};
	return { jump, play };
}

describe("createPlayheadWatch", () => {
	it("sees playback resume after a seek", () => {
		const { jump, play } = setup();
		expect(jump(200)).toBe(false);
		expect(play(2)).toBe(false);
		expect(play(5)).toBe(true);
	});

	it("doesn't take seeks for playback, forward or back", () => {
		const { jump, play } = setup();
		expect(jump(110)).toBe(false);
		expect(play(4)).toBe(false);
		expect(jump(90)).toBe(false);
		expect(play(4)).toBe(false);
	});

	it("counts nothing from before the loader came up", () => {
		const { play } = setup();
		expect(play(20, false)).toBe(false);
		expect(play(2)).toBe(false);
	});
});
