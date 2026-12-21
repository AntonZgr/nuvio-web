<script lang="ts">
	import CalendarIcon from "@lucide/svelte/icons/calendar";
	import FilmIcon from "@lucide/svelte/icons/film";
	import MapPinIcon from "@lucide/svelte/icons/map-pin";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import TvIcon from "@lucide/svelte/icons/tv";
	import MediaGrid from "#lib/components/media/grid.svelte";
	import { Badge } from "#lib/components/ui/badge/index.js";
	import { posterSrcset } from "#lib/core/images.js";
	import { getLocale, m } from "#lib/i18n/index.js";
	import { cn } from "#lib/utils.js";
	import {
		type PersonDetail,
		personAge,
		releaseYearSortKey,
	} from "#lib/watch/person.js";

	let {
		person,
		headingLevel = 1,
		preferCrew = false,
	}: {
		person: PersonDetail;
		headingLevel?: 1 | 2;
		preferCrew?: boolean;
	} = $props();

	let bioExpanded = $state(false);
	let activeTab = $state<"all" | "movies" | "series">("all");
	let activeRole = $state<"all" | "crew" | "cast">("all");

	const hasCrewCredits = $derived(
		[...person.movieCredits, ...person.tvCredits].some(
			(item) => item.creditKind === "crew" || item.creditKind === "both",
		),
	);
	const hasCastCredits = $derived(
		[...person.movieCredits, ...person.tvCredits].some(
			(item) => item.creditKind === "cast" || item.creditKind === "both",
		),
	);

	// Reset expanded/tab state when navigating between people.
	$effect(() => {
		void person.id;
		bioExpanded = false;
		activeTab = "all";
		activeRole = preferCrew && hasCrewCredits ? "crew" : "all";
	});

	const headingTag = $derived(`h${headingLevel}` as "h1" | "h2");
	const subheadingTag = $derived(
		headingLevel === 1 ? ("h2" as const) : ("h3" as const),
	);

	const allCredits = $derived.by(() => {
		const combined = [...person.movieCredits, ...person.tvCredits];
		const seen = new Set<string>();
		return combined
			.filter((item) => {
				const key = `${item.type}:${item.id}`;
				if (seen.has(key)) {
					return false;
				}
				seen.add(key);
				return true;
			})
			.sort((a, b) => {
				const yearDiff =
					releaseYearSortKey(b.releaseInfo) - releaseYearSortKey(a.releaseInfo);
				if (yearDiff !== 0) {
					return yearDiff;
				}
				const ratingA = Number(a.imdbRating ?? 0) || 0;
				const ratingB = Number(b.imdbRating ?? 0) || 0;
				return ratingB - ratingA;
			});
	});

	const baseCredits = $derived(
		activeTab === "movies"
			? person.movieCredits
			: activeTab === "series"
				? person.tvCredits
				: allCredits,
	);

	const crewCount = $derived(
		baseCredits.filter(
			(item) => item.creditKind === "crew" || item.creditKind === "both",
		).length,
	);
	const castCount = $derived(
		baseCredits.filter(
			(item) => item.creditKind === "cast" || item.creditKind === "both",
		).length,
	);
	const showRoleFilters = $derived(hasCrewCredits && hasCastCredits);

	const visibleCredits = $derived.by(() => {
		if (activeRole === "crew") {
			const filtered = baseCredits.filter(
				(item) => item.creditKind === "crew" || item.creditKind === "both",
			);
			return filtered.length > 0 ? filtered : baseCredits;
		}
		if (activeRole === "cast") {
			const filtered = baseCredits.filter(
				(item) => item.creditKind === "cast" || item.creditKind === "both",
			);
			return filtered.length > 0 ? filtered : baseCredits;
		}
		return baseCredits;
	});

	const age = $derived(personAge(person.birthday, person.deathday));
	const portraitSrcset = $derived(posterSrcset(person.profilePhoto));
	const canExpandBio = $derived((person.biography?.length ?? 0) > 280);

	function formatDate(raw: string | null): string | null {
		if (!raw) {
			return null;
		}
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
		if (!match) {
			return raw.trim();
		}
		const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
		if (Number.isNaN(date.getTime())) {
			return raw.trim();
		}
		return date.toLocaleDateString(getLocale(), {
			dateStyle: "medium",
			timeZone: "UTC",
		});
	}

	function initials(name: string): string {
		return name
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? "")
			.join("");
	}

	const bornLabel = $derived(formatDate(person.birthday));
	const diedLabel = $derived(formatDate(person.deathday));
</script>

<div class="flex flex-col gap-10">
	<section
		class="relative overflow-hidden rounded-3xl border border-border/60 bg-card/60 p-5 sm:p-8"
	>
		<div
			class="pointer-events-none absolute inset-0 bg-linear-to-br from-primary/15 via-primary/5 to-transparent"
		></div>

		<div class="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
			<div
				class="relative aspect-2/3 w-36 shrink-0 overflow-hidden rounded-2xl border border-border/60 bg-muted shadow-lg sm:w-44"
			>
				<span
					class="absolute inset-0 flex items-center justify-center bg-linear-to-br from-muted to-background text-2xl font-semibold text-muted-foreground/60"
				>
					{initials(person.name)}
				</span>
				{#if person.profilePhoto}
					<img
						src={person.profilePhoto}
						srcset={portraitSrcset?.srcset}
						sizes="(min-width: 640px) 11rem, 9rem"
						alt={person.name}
						decoding="async"
						class="relative size-full object-cover object-top"
					/>
				{/if}
			</div>

			<div class="flex min-w-0 flex-1 flex-col gap-4">
				<div class="flex flex-col gap-2">
					<div class="flex flex-wrap items-center gap-2.5">
						<svelte:element
							this={headingTag}
							class="text-3xl font-bold tracking-tight sm:text-4xl"
						>
							{person.name}
						</svelte:element>
						{#if person.knownFor}
							<Badge variant="secondary" class="gap-1">
								<SparklesIcon class="size-3" />
								{person.knownFor}
							</Badge>
						{/if}
					</div>

					{#if bornLabel || diedLabel || person.placeOfBirth}
						<div
							class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground"
						>
							{#if bornLabel}
								<span class="inline-flex items-center gap-1.5">
									<CalendarIcon class="size-3.5 shrink-0" />
									<span>
										{m.person_born()}: {bornLabel}
										{#if age !== null && !diedLabel}
											({m.person_age({ age })})
										{/if}
									</span>
								</span>
							{/if}
							{#if diedLabel}
								<span class="inline-flex items-center gap-1.5">
									<CalendarIcon class="size-3.5 shrink-0" />
									<span>
										{m.person_died()}: {diedLabel}
										{#if age !== null}
											({m.person_age({ age })})
										{/if}
									</span>
								</span>
							{/if}
							{#if person.placeOfBirth}
								<span class="inline-flex items-center gap-1.5">
									<MapPinIcon class="size-3.5 shrink-0" />
									<span>{person.placeOfBirth}</span>
								</span>
							{/if}
						</div>
					{/if}
				</div>

				{#if person.biography}
					<div class="flex flex-col items-start gap-1.5">
						<p
							class={cn(
								"max-w-prose text-sm leading-relaxed whitespace-pre-line text-foreground/85",
								!bioExpanded && canExpandBio && "line-clamp-5",
							)}
						>
							{person.biography}
						</p>
						{#if canExpandBio}
							<button
								type="button"
								class="text-sm font-semibold text-primary hover:underline"
								onclick={() => (bioExpanded = !bioExpanded)}
							>
								{bioExpanded ? m.watch_detail_less() : m.watch_detail_more()}
							</button>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</section>

	<section class="flex flex-col gap-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<svelte:element
				this={subheadingTag}
				class="text-xl font-semibold tracking-tight"
			>
				{m.person_filmography()}
			</svelte:element>

			{#if person.movieCredits.length > 0 || person.tvCredits.length > 0}
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						aria-pressed={activeTab === "all"}
						onclick={() => (activeTab = "all")}
						class={cn(
							"inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
							activeTab === "all"
								? "bg-primary text-primary-foreground"
								: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
						)}
					>
						{m.person_all_credits({ count: allCredits.length })}
					</button>
					{#if person.movieCredits.length > 0}
						<button
							type="button"
							aria-pressed={activeTab === "movies"}
							onclick={() => (activeTab = "movies")}
							class={cn(
								"inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
								activeTab === "movies"
									? "bg-primary text-primary-foreground"
									: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
							)}
						>
							<FilmIcon class="size-3.5" />
							{m.person_movies({ count: person.movieCredits.length })}
						</button>
					{/if}
					{#if person.tvCredits.length > 0}
						<button
							type="button"
							aria-pressed={activeTab === "series"}
							onclick={() => (activeTab = "series")}
							class={cn(
								"inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
								activeTab === "series"
									? "bg-primary text-primary-foreground"
									: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
							)}
						>
							<TvIcon class="size-3.5" />
							{m.person_series({ count: person.tvCredits.length })}
						</button>
					{/if}
				</div>
			{/if}
		</div>

		{#if showRoleFilters}
			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					aria-pressed={activeRole === "all"}
					onclick={() => (activeRole = "all")}
					class={cn(
						"inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
						activeRole === "all"
							? "bg-foreground text-background"
							: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
					)}
				>
					{m.person_role_all({ count: baseCredits.length })}
				</button>
				{#if crewCount > 0}
					<button
						type="button"
						aria-pressed={activeRole === "crew"}
						onclick={() => (activeRole = "crew")}
						class={cn(
							"inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
							activeRole === "crew"
								? "bg-foreground text-background"
								: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
						)}
					>
						{m.person_role_crew({ count: crewCount })}
					</button>
				{/if}
				{#if castCount > 0}
					<button
						type="button"
						aria-pressed={activeRole === "cast"}
						onclick={() => (activeRole = "cast")}
						class={cn(
							"inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
							activeRole === "cast"
								? "bg-foreground text-background"
								: "bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
						)}
					>
						{m.person_role_cast({ count: castCount })}
					</button>
				{/if}
			</div>
		{/if}

		{#if visibleCredits.length > 0}
			<MediaGrid items={visibleCredits} showRole />
		{:else}
			<p class="text-sm text-muted-foreground">{m.person_no_credits()}</p>
		{/if}
	</section>
</div>
