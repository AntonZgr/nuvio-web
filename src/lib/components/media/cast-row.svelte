<script lang="ts">
	import type { MetaCastMember } from "#lib/addons/index.js";
	import ScrollRail from "#lib/components/layout/scroll-rail.svelte";
	import { m } from "#lib/i18n/index.js";
	import { browserServices } from "#lib/services/browser.js";
	import type { Person } from "#lib/services/people.service.js";
	import { PEOPLE } from "#lib/services/tokens.js";
	import { personRoutePath } from "#lib/watch/person.js";
	import { browser } from "$app/env";
	import { resolve } from "$app/paths";

	let {
		members,
		names = [],
		from = null,
		class: className,
	}: {
		members?: MetaCastMember[];
		names?: string[];
		from?: { type: string; id: string } | null;
		class?: string;
	} = $props();

	const entries = $derived<MetaCastMember[]>(
		members && members.length > 0 ? members : names.map((name) => ({ name })),
	);

	let people = $state<Record<string, Person>>({});
	$effect(() => {
		if (!browser) {
			return;
		}
		for (const member of entries) {
			// Skip Wikipedia when the addon already supplied portrait art; still
			// fetch when missing so Cinemeta titles keep actor photos and bios.
			if (member.photo) {
				continue;
			}
			const name = member.name;
			if (!(name in people)) {
				people[name] = { name, photo: null, bio: null, born: null };
				void browserServices
					.get(PEOPLE)
					.info(name)
					.then((info) => {
						people[name] = info;
					});
			}
		}
	});

	const currentYear = new Date().getFullYear();

	function initials(name: string): string {
		return name
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? "")
			.join("");
	}
</script>

<ScrollRail label={m.common_cast()} class={className} trackClass="gap-3 pb-2">
	{#each entries as member (member.tmdbId ? `tmdb:${member.tmdbId}` : member.name)}
		{@const person = people[member.name]}
		{@const photo = member.photo ?? person?.photo ?? null}
		<a
			href={resolve(
				personRoutePath({ tmdbId: member.tmdbId, name: member.name, from }),
			)}
			class="group/cast flex w-40 shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2.5 content-auto transition-colors hover:border-primary/40 hover:bg-card"
		>
			<div class="relative aspect-square w-full overflow-hidden rounded-lg bg-muted">
				<span class="absolute inset-0 flex items-center justify-center bg-linear-to-br from-muted to-background text-lg font-semibold text-muted-foreground/50">
					{initials(member.name)}
				</span>
				{#if photo}
					<img
						src={photo}
						alt={member.name}
						loading="lazy"
						decoding="async"
						class="relative size-full object-cover object-top transition-transform duration-200 group-hover/cast:scale-105"
					/>
				{/if}
			</div>
			<div class="min-w-0">
				<p class="truncate text-sm font-semibold">
					{member.name}
					{#if person?.born}
						<span class="font-normal text-muted-foreground">
							· {currentYear - person.born}
						</span>
					{/if}
				</p>
				{#if member.character}
					<p class="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">
						{member.character}
					</p>
				{:else if person?.bio}
					<p class="mt-0.5 line-clamp-3 text-xs leading-snug text-muted-foreground">
						{person.bio}
					</p>
				{/if}
			</div>
		</a>
	{/each}
</ScrollRail>
