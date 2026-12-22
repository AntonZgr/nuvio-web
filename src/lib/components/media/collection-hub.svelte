<script lang="ts">
	import { loadCollectionRows } from "#lib/addons/addons.remote.js";
	import type { CollectionRowSlot } from "#lib/addons/catalog-queries.js";
	import type { Meta, MetaPreview } from "#lib/addons/types.js";
	import EmptyState from "#lib/components/feedback/empty-state.svelte";
	import MediaHero from "#lib/components/media/hero.svelte";
	import MediaRow from "#lib/components/media/row.svelte";
	import { Button } from "#lib/components/ui/button/index.js";
	import { Spinner } from "#lib/components/ui/spinner/index.js";
	import { streamed } from "#lib/core/stream.svelte.js";
	import { m } from "#lib/i18n/index.js";

	const BATCH_SIZE = 8;

	let {
		meta,
		addonName = null,
		addonId = "",
		initialSlots,
	}: {
		meta: Meta;
		addonName?: string | null;
		addonId?: string;
		initialSlots: Promise<CollectionRowSlot[]>;
	} = $props();

	const sources = $derived(meta.collection?.sources ?? []);
	const slotsStream = streamed(() => initialSlots, [] as CollectionRowSlot[]);

	function rowKey(row: { type: string; catalogId: string }): string {
		return `${row.type}:${row.catalogId}`;
	}

	let streamedMetas = $state<Record<string, MetaPreview[]>>({});
	let extraRows = $state<
		Array<{
			type: string;
			catalogId: string;
			title: string;
			metas: MetaPreview[];
		}>
	>([]);
	let loadedCount = $state(0);
	let loadingMore = $state(false);
	let seededInitial = false;

	$effect(() => {
		if (!slotsStream.ready) {
			return;
		}
		const slots = slotsStream.current;
		if (!seededInitial) {
			seededInitial = true;
			loadedCount = Math.max(loadedCount, slots.length);
			if (slots.length === 0 && sources.length > 0 && addonId) {
				void showMore();
				return;
			}
		}
		for (const slot of slots) {
			const key = rowKey(slot);
			void slot.metas.then((metas) => {
				streamedMetas[key] = metas;
			});
		}
	});

	const initialRows = $derived(
		slotsStream.current.map((slot) => ({
			...slot,
			metas: streamedMetas[rowKey(slot)],
		})),
	);

	const allSettledInitial = $derived(
		slotsStream.ready && initialRows.every((row) => row.metas !== undefined),
	);
	const initialNonEmpty = $derived(
		initialRows.filter((row) => (row.metas?.length ?? 0) > 0),
	);
	const extraNonEmpty = $derived(
		extraRows.filter((row) => row.metas.length > 0),
	);
	const visibleRows = $derived([...initialNonEmpty, ...extraNonEmpty]);
	const pendingInitial = $derived(
		initialRows.filter((row) => row.metas === undefined),
	);

	const remainingCount = $derived(Math.max(0, sources.length - loadedCount));
	const isEmpty = $derived(
		allSettledInitial &&
			!loadingMore &&
			visibleRows.length === 0 &&
			remainingCount === 0,
	);

	async function showMore() {
		if (loadingMore || !addonId || remainingCount === 0) {
			return;
		}
		const nextBatch = sources.slice(loadedCount, loadedCount + BATCH_SIZE);
		if (nextBatch.length === 0) {
			return;
		}
		loadingMore = true;
		try {
			const rows = await loadCollectionRows({ addonId, sources: nextBatch });
			const seen = new Set([
				...initialRows.map(rowKey),
				...extraRows.map(rowKey),
			]);
			extraRows = [
				...extraRows,
				...rows.filter((row) => !seen.has(rowKey(row))),
			];
			loadedCount += nextBatch.length;
		} finally {
			loadingMore = false;
		}
	}
</script>

<MediaHero
	title={meta.name}
	logo={meta.logo ?? null}
	background={meta.background ?? meta.poster ?? null}
	poster={meta.poster ?? null}
	eyebrow={addonName ? m.collection_eyebrow({ addon: addonName }) : null}
	description={meta.description ?? null}
/>

<div class="mt-8 flex flex-col gap-10 pb-16">
	{#each visibleRows as row (`${row.type}:${row.catalogId}`)}
		<MediaRow title={row.title} items={row.metas ?? []} />
	{/each}

	{#if !slotsStream.ready || pendingInitial.length > 0 || loadingMore}
		{#each Array(slotsStream.ready ? Math.min(pendingInitial.length || 2, 4) : 3) as _, index (index)}
			<section class="flex flex-col gap-3" aria-hidden="true">
				<div class="skeleton h-6 w-48 rounded-md"></div>
				<div class="flex gap-4 overflow-hidden">
					{#each Array(6) as __, cardIndex (cardIndex)}
						<div class="w-40 shrink-0 sm:w-44">
							<div class="skeleton aspect-2/3 w-full rounded-xl"></div>
							<div class="skeleton mt-2 h-4 w-3/4 rounded"></div>
						</div>
					{/each}
				</div>
			</section>
		{/each}
	{/if}

	{#if isEmpty}
		<EmptyState title={meta.name} description={m.collection_empty()} />
	{/if}

	{#if remainingCount > 0 && addonId}
		<div class="flex justify-center pt-2">
			<Button
				variant="outline"
				size="lg"
				disabled={loadingMore}
				onclick={showMore}
			>
				{#if loadingMore}
					<Spinner data-icon="inline-start" />
				{/if}
				{m.collection_load_more({ count: remainingCount })}
			</Button>
		</div>
	{/if}
</div>
