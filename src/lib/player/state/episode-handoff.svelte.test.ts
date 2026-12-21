import { describe, expect, it, vi } from "vitest";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

const { createEpisodeHandoff } = await import("./episode-handoff.svelte.ts");

// `$effect` never runs here: what the player is shown is all `$derived`.
function setup() {
	const page = $state({
		id: "tt1:1:1",
		playable: "https://cdn.test/e1.mkv" as string | null,
		loading: false,
	});
	const hold = createEpisodeHandoff({
		id: () => page.id,
		playable: () => page.playable,
		loading: () => page.loading,
	});
	return { page, hold };
}

describe("createEpisodeHandoff", () => {
	it("shows what the page plays when nothing is held", () => {
		const { hold } = setup();
		expect(hold.src).toBe("https://cdn.test/e1.mkv");
		expect(hold.pending).toBe(false);
	});

	it("keeps the previous stream while the next episode resolves", () => {
		const { page, hold } = setup();
		hold.go("/player/series/tt1%3A1%3A2" as never);
		page.id = "tt1:1:2";
		page.playable = null;
		page.loading = true;
		expect(hold.src).toBe("https://cdn.test/e1.mkv");
		expect(hold.pending).toBe(true);
	});

	it("swaps to the next stream as soon as it is playable", () => {
		const { page, hold } = setup();
		hold.go("/player/series/tt1%3A1%3A2" as never);
		page.id = "tt1:1:2";
		page.playable = null;
		page.loading = true;
		page.playable = "https://cdn.test/e2.mkv";
		page.loading = false;
		expect(hold.src).toBe("https://cdn.test/e2.mkv");
		expect(hold.pending).toBe(false);
	});

	it("lets go when the next episode turns out not to play here", () => {
		const { page, hold } = setup();
		hold.go("/player/series/tt1%3A1%3A2" as never);
		page.id = "tt1:1:2";
		page.playable = null;
		page.loading = false;
		expect(hold.src).toBeNull();
		expect(hold.pending).toBe(false);
	});
});
