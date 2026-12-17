/**
 * A peak limiter for the in-browser audio fix's stereo downmix. Folding 5.1
 * or 7.1 into two channels adds the center and the surrounds onto left and
 * right, so a loud scene goes past full scale (up to +7.6 dB on 5.1) and the
 * encoder hard-clips it. Scaling the whole mix down instead (FFmpeg's `-ac 2`)
 * keeps it clean but costs those same 7.6 dB everywhere, dialogue included.
 *
 * This keeps the level and only pulls the peaks down. It works a block at a
 * time (a decoded frame, tens of milliseconds), which is its look-ahead: the
 * gain is already down when the peak in that block arrives. It then recovers
 * smoothly once the mix is back under the ceiling.
 */

/**
 * −1.5 dBFS. A lossy encoder overshoots what it is fed on dense content
 * (measured: +1.3 dB from Opus on loud 5.1 noise), so the usual −1 dB
 * true-peak headroom for AAC / Opus, plus a margin.
 */
export const LIMITER_CEILING = 10 ** (-1.5 / 20);
/** Time constant of the recovery after a peak. */
const RELEASE_SECONDS = 0.3;
/** Frames over which the gain moves down at the start of a block. */
const ATTACK_FRAMES = 64;

export class PeakLimiter {
	#gain = 1;

	/** The gain the last block ended on : 1 when nothing is being limited. */
	get gain(): number {
		return this.#gain;
	}

	/** Limits `left` and `right` in place. */
	process(left: Float32Array, right: Float32Array, sampleRate: number): void {
		const frames = left.length;
		if (frames === 0) {
			return;
		}
		let peak = 0;
		for (let frame = 0; frame < frames; frame++) {
			peak = Math.max(peak, Math.abs(left[frame]), Math.abs(right[frame]));
		}
		const target = peak > LIMITER_CEILING ? LIMITER_CEILING / peak : 1;
		const start = this.#gain;
		const attacking = target < start;
		const end = attacking
			? target
			: Math.min(
					target,
					start +
						(1 - start) *
							(1 - Math.exp(-frames / (RELEASE_SECONDS * sampleRate))),
				);
		if (start === 1 && end === 1) {
			return;
		}
		const ramp = attacking ? Math.min(ATTACK_FRAMES, frames) : frames;
		for (let frame = 0; frame < frames; frame++) {
			const gain = start + (end - start) * Math.min(1, frame / ramp);
			// The attack ramp can leave a peak in its first frames a hair over.
			left[frame] = clamp(left[frame] * gain);
			right[frame] = clamp(right[frame] * gain);
		}
		this.#gain = end;
	}
}

function clamp(value: number): number {
	return Math.max(-LIMITER_CEILING, Math.min(LIMITER_CEILING, value));
}
