<script lang="ts">
	import EmptyState from "#lib/components/feedback/empty-state.svelte";
	import TmdbKeyAlert from "#lib/components/feedback/tmdb-key-alert.svelte";
	import MediaGrid from "#lib/components/media/grid.svelte";
	import PersonProfile from "#lib/components/media/person-profile.svelte";
	import { streamed } from "#lib/core/stream.svelte.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import { m } from "#lib/i18n/index.js";
	import { parsePersonRouteId } from "#lib/watch/person.js";

	let { data } = $props();

	const personStream = streamed(
		() => data.person,
		null as Awaited<typeof data.person>,
	);
	const person = $derived(personStream.current);
	const personStatusStream = streamed(
		() => data.personStatus,
		null as Awaited<typeof data.personStatus> | null,
	);
	const personStatus = $derived(personStatusStream.current);
	const loading = $derived(!personStream.ready);
	const fallbackName = $derived(
		data.hintName ??
			parsePersonRouteId(data.id).name ??
			m.person_title_fallback(),
	);
	const showTmdbAlert = $derived(
		personStatusStream.ready &&
			personStatus !== null &&
			!personStatus.tmdbConfigured &&
			(!person ||
				(person.movieCredits.length === 0 && person.tvCredits.length === 0)),
	);

	$effect(() => {
		pageTitle.set(person?.name ?? fallbackName);
	});
</script>

{#if loading}
	<div class="flex flex-col gap-10">
		<div class="rounded-3xl border border-border/60 bg-card/60 p-5 sm:p-8">
			<div class="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
				<div class="skeleton aspect-2/3 w-36 shrink-0 rounded-2xl sm:w-44"></div>
				<div class="flex flex-1 flex-col gap-4">
					<div class="skeleton h-9 w-64 rounded-lg"></div>
					<div class="skeleton h-4 w-48 rounded"></div>
					<div class="flex flex-col gap-2">
						<div class="skeleton h-4 w-full max-w-prose rounded"></div>
						<div class="skeleton h-4 w-5/6 max-w-prose rounded"></div>
						<div class="skeleton h-4 w-2/3 max-w-prose rounded"></div>
					</div>
				</div>
			</div>
		</div>
		<MediaGrid items={[]} loading skeletonCount={12} />
	</div>
{:else if person}
	<div class="flex flex-col gap-6">
		{#if showTmdbAlert}
			<TmdbKeyAlert />
		{/if}
		<PersonProfile {person} preferCrew={data.preferCrew} />
	</div>
{:else}
	<div class="flex flex-col gap-6">
		{#if showTmdbAlert}
			<TmdbKeyAlert />
		{/if}
		<EmptyState
			title={m.person_not_found()}
			description={m.person_not_found_body({ name: fallbackName })}
		/>
	</div>
{/if}
