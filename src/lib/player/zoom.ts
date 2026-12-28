export interface Size {
	width: number;
	height: number;
}

/** Black border baked into the picture: the share of it on each side. */
export interface Bars {
	x: number;
	y: number;
}

export const NO_BARS: Bars = { x: 0, y: 0 };

const BLACK = 24;
// Compression leaves a few lit pixels in a bar, along the picture's edge.
const MAX_LIT = 0.02;
// Wider than any real letterbox: a dark scene or a logo on black.
const MAX_BAR = 0.2;
const MIN_BAR = 0.015;
const MIN_KEPT = 0.65;

function bordersOf(length: number, isBlack: (index: number) => boolean) {
	let start = 0;
	while (start < length && isBlack(start)) {
		start += 1;
	}
	if (start === length) {
		return 1;
	}
	let end = 0;
	while (isBlack(length - 1 - end)) {
		end += 1;
	}
	// One more line: the picture's edge blurs into the bar when scaled down.
	const border = Math.min(start, end);
	return border > 0 ? (border + 1) / length : 0;
}

/** The black borders of an RGBA frame, or null when it's too dark to tell. */
export function measureBars(
	pixels: ArrayLike<number>,
	{ width, height }: Size,
): Bars | null {
	const isBlack = (x: number, y: number) => {
		const offset = (y * width + x) * 4;
		return (
			pixels[offset] <= BLACK &&
			pixels[offset + 1] <= BLACK &&
			pixels[offset + 2] <= BLACK
		);
	};
	const blackRow = (y: number) => {
		let lit = 0;
		for (let x = 0; x < width; x++) {
			lit += isBlack(x, y) ? 0 : 1;
		}
		return lit <= width * MAX_LIT;
	};
	const blackColumn = (x: number) => {
		let lit = 0;
		for (let y = 0; y < height; y++) {
			lit += isBlack(x, y) ? 0 : 1;
		}
		return lit <= height * MAX_LIT;
	};
	const bars = {
		x: bordersOf(width, blackColumn),
		y: bordersOf(height, blackRow),
	};
	return bars.x > MAX_BAR || bars.y > MAX_BAR ? null : bars;
}

/** What two frames agree is border: a real one is there in both. */
export function commonBars(a: Bars, b: Bars): Bars {
	return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
}

export function hasBars(bars: Bars): boolean {
	return bars.x >= MIN_BAR || bars.y >= MIN_BAR;
}

/**
 * On a screen wider than the frame, a letterboxed picture grows only until its
 * bars are out: filling the width too would crop the picture itself.
 */
function stopsAtBars(frame: Size, box: Size, bars: Bars): boolean {
	const wider = box.width / box.height / (frame.width / frame.height);
	return wider > 1.02 && bars.y >= MIN_BAR;
}

/** How much to scale a `contain`ed frame so what's inside its bars fills `box`. */
export function fillScale(frame: Size, box: Size, bars: Bars): number {
	if (!(frame.width && frame.height && box.width && box.height)) {
		return 1;
	}
	const fit = Math.min(box.width / frame.width, box.height / frame.height);
	const toHeight = box.height / (frame.height * fit * (1 - 2 * bars.y));
	if (stopsAtBars(frame, box, bars)) {
		return toHeight;
	}
	return Math.max(box.width / (frame.width * fit * (1 - 2 * bars.x)), toHeight);
}

/** Whether filling `box` keeps enough of the picture to do it unasked. */
export function worthFilling(frame: Size, box: Size, bars: Bars): boolean {
	const picture =
		(frame.width * (1 - 2 * bars.x)) / (frame.height * (1 - 2 * bars.y));
	const screen = box.width / box.height;
	if (stopsAtBars(frame, box, bars)) {
		return screen / picture >= MIN_KEPT;
	}
	return Math.min(picture, screen) / Math.max(picture, screen) >= MIN_KEPT;
}
