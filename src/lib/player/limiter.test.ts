import { describe, expect, it } from "vitest";
import { LIMITER_CEILING, PeakLimiter } from "./limiter.ts";

const RATE = 48_000;
const block = (frames: number, value: (frame: number) => number) =>
	Float32Array.from({ length: frames }, (_, frame) => value(frame));
const sine = (amplitude: number) => (frame: number) =>
	amplitude * Math.sin((2 * Math.PI * 1000 * frame) / RATE);
const peak = (...planes: Float32Array[]) =>
	Math.max(...planes.flatMap((plane) => [...plane].map(Math.abs)));

describe("PeakLimiter", () => {
	it("leaves a mix under the ceiling untouched", () => {
		const limiter = new PeakLimiter();
		const left = block(1536, sine(0.8));
		const right = block(1536, sine(-0.5));
		const [before, after] = [left.slice(), right.slice()];
		limiter.process(left, right, RATE);
		expect(left).toEqual(before);
		expect(right).toEqual(after);
		expect(limiter.gain).toBe(1);
	});

	it("never lets a 5.1 fold-down past the ceiling", () => {
		const limiter = new PeakLimiter();
		for (let index = 0; index < 50; index++) {
			// A peak anywhere in the block, the first frame included.
			const left = block(1536, (frame) =>
				frame === (index * 97) % 1536 ? 2.4 : sine(1.6)(frame),
			);
			const right = block(1536, sine(-2.1));
			limiter.process(left, right, RATE);
			expect(peak(left, right)).toBeLessThanOrEqual(LIMITER_CEILING);
		}
	});

	it("scales a loud block rather than flattening its waveform", () => {
		const limiter = new PeakLimiter();
		// Warm up so the gain is already down at the block's start.
		limiter.process(block(1536, sine(2)), block(1536, sine(2)), RATE);
		const input = block(1536, sine(2));
		const left = input.slice();
		limiter.process(left, block(1536, sine(2)), RATE);
		// Every frame by the same gain: the sine keeps its shape, only quieter.
		for (const [frame, value] of left.entries()) {
			expect(value).toBeCloseTo(input[frame] * limiter.gain, 5);
		}
		expect(peak(left)).toBeCloseTo(LIMITER_CEILING, 2);
	});

	it("recovers smoothly once the peaks are over", () => {
		const limiter = new PeakLimiter();
		limiter.process(block(1536, sine(2)), block(1536, sine(2)), RATE);
		expect(limiter.gain).toBeCloseTo(LIMITER_CEILING / 2, 2);
		const gains: number[] = [];
		for (let index = 0; index < 100; index++) {
			limiter.process(block(1536, sine(0.3)), block(1536, sine(0.3)), RATE);
			gains.push(limiter.gain);
		}
		for (let index = 1; index < gains.length; index++) {
			expect(gains[index]).toBeGreaterThanOrEqual(gains[index - 1]);
		}
		// 100 blocks of 32 ms is ~10 time constants: back to unity.
		expect(gains.at(-1)).toBeGreaterThan(0.999);
	});
});
