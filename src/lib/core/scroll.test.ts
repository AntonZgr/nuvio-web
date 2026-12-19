import { afterEach, describe, expect, it, vi } from "vitest";
import { captureScrollY, restoreScrollY } from "./scroll.js";

describe("scroll helpers", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("captures window.scrollY in browser environment", () => {
		vi.stubGlobal("window", { scrollY: 420 });
		expect(captureScrollY()).toBe(420);
	});

	it("restores scroll position with instant behavior on next animation frame", async () => {
		const scrollTo = vi.fn();
		vi.stubGlobal("window", { scrollY: 0, scrollTo });
		vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
			cb(0);
			return 1;
		});

		restoreScrollY(640);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(scrollTo).toHaveBeenCalledWith({ top: 640, behavior: "instant" });
	});

	it("retries across frames until scrollHeight can reach y", async () => {
		const scrollTo = vi.fn();
		const docEl = { scrollHeight: 800 };
		vi.stubGlobal("window", { scrollY: 0, innerHeight: 700, scrollTo });
		vi.stubGlobal("document", { documentElement: docEl });

		let frame = 0;
		const queue: FrameRequestCallback[] = [];
		vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
			queue.push(cb);
			return ++frame;
		});

		restoreScrollY(1200);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(queue).toHaveLength(1);
		queue.shift()?.(0);
		expect(scrollTo).toHaveBeenCalledTimes(1);
		expect(queue).toHaveLength(1);

		docEl.scrollHeight = 2500;
		queue.shift()?.(16);
		expect(scrollTo).toHaveBeenCalledTimes(2);
		expect(scrollTo).toHaveBeenLastCalledWith({
			top: 1200,
			behavior: "instant",
		});
		expect(queue).toHaveLength(0);
	});

	it("stops retrying once the user interacts", async () => {
		const scrollTo = vi.fn();
		const listeners = new Map<string, EventListener>();
		const docEl = { scrollHeight: 800 };
		vi.stubGlobal("window", {
			scrollY: 0,
			innerHeight: 700,
			scrollTo,
			addEventListener: (name: string, fn: EventListener) =>
				listeners.set(name, fn),
			removeEventListener: (name: string) => listeners.delete(name),
		});
		vi.stubGlobal("document", { documentElement: docEl });

		const queue: FrameRequestCallback[] = [];
		vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
			queue.push(cb);
			return queue.length;
		});

		restoreScrollY(1200);
		await new Promise((resolve) => setTimeout(resolve, 0));
		queue.shift()?.(0);
		expect(queue).toHaveLength(1);

		listeners.get("wheel")?.(new Event("wheel"));
		queue.shift()?.(16);
		expect(scrollTo).toHaveBeenCalledTimes(1);
		expect(queue).toHaveLength(0);
	});

	it("no-ops when y <= 0", async () => {
		const scrollTo = vi.fn();
		vi.stubGlobal("window", { scrollY: 0, scrollTo });

		restoreScrollY(0);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(scrollTo).not.toHaveBeenCalled();
	});
});
