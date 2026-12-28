<script lang="ts">
	let { video }: { video: HTMLVideoElement } = $props();

	let cues = $state.raw<VTTCue[]>([]);

	// The browser draws cues inside the video, so zooming would push them out of
	// the frame: they're drawn here instead.
	$effect(() => {
		const list = video.textTracks;
		let tracks: TextTrack[] = [];
		const read = () => {
			cues = tracks
				.filter((track) => track.mode === "showing")
				.flatMap((track) => [...(track.activeCues ?? [])] as VTTCue[]);
		};
		const release = () => {
			for (const track of tracks) {
				track.removeEventListener("cuechange", read);
			}
		};
		const listen = () => {
			release();
			tracks = [...list];
			for (const track of tracks) {
				track.addEventListener("cuechange", read);
			}
			read();
		};
		listen();
		list.addEventListener("change", listen);
		list.addEventListener("addtrack", listen);
		list.addEventListener("removetrack", listen);
		return () => {
			release();
			list.removeEventListener("change", listen);
			list.removeEventListener("addtrack", listen);
			list.removeEventListener("removetrack", listen);
		};
	});
</script>

<div
  class="zoomed-cues pointer-events-none absolute inset-x-0 bottom-[5%] flex flex-col items-center px-[5%] text-center whitespace-pre-line"
  data-testid="zoomed-cues"
>
  {#each cues as cue (cue)}
    <p>
      <span
        {@attach (node) => {
          node.replaceChildren(cue.getCueAsHTML());
        }}
      ></span>
    </p>
  {/each}
</div>

<style>
  .zoomed-cues {
    font-size: var(--cue-size);
    line-height: 1.3;
  }

  .zoomed-cues span {
    color: var(--cue-color);
    background-color: var(--cue-bg);
    text-shadow: var(--cue-shadow);
  }
</style>
