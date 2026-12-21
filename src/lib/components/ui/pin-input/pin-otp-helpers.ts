export const PIN_LENGTH = 4;

/** Keep only ASCII digits from pasted text, capped at `PIN_LENGTH`. */
export function extractPinDigits(raw: string): string {
	return raw.replace(/\D/g, "").slice(0, PIN_LENGTH);
}
