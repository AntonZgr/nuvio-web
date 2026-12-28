import { describe, expect, it } from "vitest";
import {
	commonBars,
	fillScale,
	hasBars,
	measureBars,
	NO_BARS,
	worthFilling,
} from "./zoom.ts";

const FRAME = { width: 160, height: 90 };
const SCREEN = { width: 1920, height: 1080 };

/** A frame whose pixels are `level` grey where `lit` says so, else near-black. */
function frame(lit: (x: number, y: number) => boolean, level = 120) {
	const pixels = new Uint8ClampedArray(FRAME.width * FRAME.height * 4);
	for (let y = 0; y < FRAME.height; y++) {
		for (let x = 0; x < FRAME.width; x++) {
			pixels.fill(
				lit(x, y) ? level : 8,
				(y * FRAME.width + x) * 4,
				(y * FRAME.width + x) * 4 + 4,
			);
		}
	}
	return pixels;
}

describe("measureBars", () => {
	it("finds none in a picture that reaches the edges", () => {
		expect(
			measureBars(
				frame(() => true),
				FRAME,
			),
		).toEqual(NO_BARS);
	});

	it("measures a letterbox and a pillarbox, one line over", () => {
		expect(
			measureBars(
				frame((_, y) => y >= 11 && y < 79),
				FRAME,
			),
		).toEqual({ x: 0, y: 12 / 90 });
		expect(
			measureBars(
				frame((x) => x >= 20 && x < 140),
				FRAME,
			),
		).toEqual({ x: 21 / 160, y: 0 });
	});

	it("ignores a few lit pixels of compression noise in a bar", () => {
		const bars = measureBars(
			frame((x, y) => (y >= 11 && y < 79) || (y === 5 && x < 3)),
			FRAME,
		);
		expect(bars).toEqual({ x: 0, y: 12 / 90 });
	});

	it("takes the smaller side, so nothing off-centre is cut", () => {
		const bars = measureBars(
			frame((_, y) => y >= 15 && y < 85),
			FRAME,
		);
		expect(bars).toEqual({ x: 0, y: 6 / 90 });
	});

	it("can't tell on a black frame or a small logo on black", () => {
		expect(
			measureBars(
				frame(() => false),
				FRAME,
			),
		).toBeNull();
		expect(
			measureBars(
				frame((x, y) => x > 60 && x < 100 && y > 40 && y < 50),
				FRAME,
			),
		).toBeNull();
	});
});

describe("commonBars / hasBars", () => {
	it("drops the border as soon as one frame fills it", () => {
		const letterbox = { x: 0, y: 0.13 };
		expect(hasBars(commonBars(letterbox, { x: 0.05, y: 0.12 }))).toBe(true);
		expect(hasBars(commonBars(letterbox, NO_BARS))).toBe(false);
	});
});

describe("fillScale", () => {
	it("is 1 when the frame already fills the box, or a size is unknown", () => {
		expect(fillScale(SCREEN, SCREEN, NO_BARS)).toBe(1);
		expect(fillScale({ width: 0, height: 0 }, SCREEN, NO_BARS)).toBe(1);
	});

	it("covers the box with a wide frame", () => {
		expect(
			fillScale({ width: 1920, height: 800 }, SCREEN, NO_BARS),
		).toBeCloseTo(1.35);
	});

	it("pushes baked bars out of the box", () => {
		expect(fillScale(SCREEN, SCREEN, { x: 0, y: 0.125 })).toBeCloseTo(4 / 3);
	});

	it("fills an ultrawide screen with a letterboxed 16:9 file, uncropped", () => {
		const ultrawide = { width: 2560, height: 1080 };
		expect(fillScale(SCREEN, ultrawide, { x: 0, y: 0.125 })).toBeCloseTo(4 / 3);
	});
});

describe("a letterboxed file on a screen wider than it", () => {
	const ultrawide = { width: 3440, height: 1440 };

	it("stops where the bars end, short of cropping the picture", () => {
		// 1.85 and 2.00 pictures in a 16:9 file: narrower than the screen.
		for (const y of [0.02, 0.055]) {
			expect(fillScale(SCREEN, ultrawide, { x: 0, y })).toBeCloseTo(
				1 / (1 - 2 * y),
			);
			expect(worthFilling(SCREEN, ultrawide, { x: 0, y })).toBe(true);
		}
	});

	it("still fills the width when there are no bars to stop at", () => {
		expect(fillScale(SCREEN, ultrawide, NO_BARS)).toBeCloseTo(1.344);
	});
});

describe("worthFilling", () => {
	const letterbox = { x: 0, y: 0.128 };

	it("accepts a scope film on a 16:9 screen, not on an upright phone", () => {
		expect(worthFilling(SCREEN, SCREEN, letterbox)).toBe(true);
		expect(worthFilling(SCREEN, { width: 390, height: 844 }, letterbox)).toBe(
			false,
		);
	});
});
