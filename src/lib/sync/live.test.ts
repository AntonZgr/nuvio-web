import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_GRACE_MS, LiveSync } from "./live.ts";

vi.mock("$app/paths", () => ({ resolve: (path: string) => `/${path}` }));

class FakeEventSource {
	static readonly CLOSED = 2;
	static opened: FakeEventSource[] = [];
	readyState = 0;
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	constructor(readonly url: string) {
		FakeEventSource.opened.push(this);
	}
	addEventListener(): void {
		// no events in these tests
	}
	close(): void {
		this.readyState = FakeEventSource.CLOSED;
	}
}

function live() {
	const poll = vi.fn();
	const sync = new LiveSync(7, { poll, catchUp: vi.fn(), change: vi.fn() });
	return { sync, poll };
}

const open = () =>
	FakeEventSource.opened.filter(
		(source) => source.readyState !== FakeEventSource.CLOSED,
	);

beforeEach(() => {
	vi.useFakeTimers();
	FakeEventSource.opened = [];
	vi.stubGlobal("EventSource", FakeEventSource);
	vi.stubGlobal("navigator", { onLine: true });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("LiveSync while the tab is hidden", () => {
	it("closes the stream and stops polling once hidden past the grace period", () => {
		const { sync, poll } = live();
		sync.connect();
		expect(open()).toHaveLength(1);

		sync.suspend();
		vi.advanceTimersByTime(HIDDEN_GRACE_MS - 1);
		expect(open()).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(open()).toHaveLength(0);

		poll.mockClear();
		vi.advanceTimersByTime(60 * 60_000);
		expect(poll).not.toHaveBeenCalled();
		// nothing reconnects it behind the user's back
		sync.connect();
		expect(open()).toHaveLength(0);
		sync.close();
	});

	it("keeps the stream through a quick switch away and back", () => {
		const { sync } = live();
		sync.connect();
		sync.suspend();
		vi.advanceTimersByTime(HIDDEN_GRACE_MS / 2);
		sync.resume();
		vi.advanceTimersByTime(HIDDEN_GRACE_MS * 2);
		expect(FakeEventSource.opened).toHaveLength(1);
		expect(open()).toHaveLength(1);
		sync.close();
	});

	it("reopens the stream and the poll on resume", () => {
		const { sync, poll } = live();
		sync.connect();
		sync.suspend();
		vi.advanceTimersByTime(HIDDEN_GRACE_MS);
		sync.resume();
		expect(open()).toHaveLength(1);
		expect(open()[0].url).toBe("/api/events?profile=7");
		poll.mockClear();
		vi.advanceTimersByTime(90_000);
		expect(poll).toHaveBeenCalledTimes(1);
		sync.close();
	});
});
