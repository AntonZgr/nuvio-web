<script lang="ts">
	import CompassIcon from "@lucide/svelte/icons/compass";
	import FilmIcon from "@lucide/svelte/icons/film";
	import LayoutGridIcon from "@lucide/svelte/icons/layout-grid";
	import ShapesIcon from "@lucide/svelte/icons/shapes";
	import TvIcon from "@lucide/svelte/icons/tv";
	import { untrack } from "svelte";
	import { browseCatalog } from "#lib/addons/addons.remote.js";
	import type { MetaPreview } from "#lib/addons/index.js";
	import EmptyState from "#lib/components/feedback/empty-state.svelte";
	import QueryError from "#lib/components/feedback/query-error.svelte";
	import ChoiceList from "#lib/components/layout/choice-list.svelte";
	import FilterDrawer from "#lib/components/layout/filter-drawer.svelte";
	import MediaGrid from "#lib/components/media/grid.svelte";
	import { Button } from "#lib/components/ui/button/index.js";
	import { captureScrollY, restoreScrollY } from "#lib/core/scroll.js";
	import { streamed } from "#lib/core/stream.svelte.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import {
		type CachedDiscoverCatalog,
		type CachedDiscoverData,
		readDiscoverCache,
		writeDiscoverCatalogsCache,
		writeDiscoverPageCache,
	} from "#lib/discover/discover-cache.js";
	import { m } from "#lib/i18n/index.js";
	import { genreIcon } from "#lib/search/genre-icons.js";
	import { syncOwner } from "#lib/sync/types.js";
	import { goto, invalidateAll } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { navigating, page } from "$app/state";
	import type { Snapshot } from "./$types";

	pageTitle.set(m.nav_discover());

	let { data } = $props();

	// The catalog list streams in from the load (unawaited) so nav isn't blocked;
	// `selectedKey` / `genre` are read straight off the URL. Snapshot + client
	// cache keep catalogs and previously loaded pages mounted across Back nav so
	// skeletons never collapse scroll height before restoreScrollY runs.
	const owner = $derived(
		data.accountKey && data.profile
			? syncOwner(data.accountKey, data.profile.profile_index)
			: null,
	);
	let cached = $state<CachedDiscoverData | null>(null);
	$effect(() => {
		cached = owner ? readDiscoverCache(owner) : null;
	});

	const catalogsStream = streamed(
		() => data.catalogs,
		[] as Awaited<typeof data.catalogs>,
	);
	let restoredCatalogs = $state<CachedDiscoverCatalog[] | null>(null);
	const catalogs = $derived(
		catalogsStream.ready
			? catalogsStream.current
			: (restoredCatalogs ?? cached?.catalogs ?? catalogsStream.current),
	);
	const catalogsReady = $derived(
		catalogsStream.ready ||
			restoredCatalogs !== null ||
			(cached?.catalogs?.length ?? 0) > 0,
	);
	const selectedKey = $derived(data.selectedKey ?? null);
	const genre = $derived(data.genre ?? "");

	// The `?c=` catalog if it matches, else the first available one.
	const selected = $derived(
		catalogs.find(
			(entry) => `${entry.addonId}|${entry.type}|${entry.id}` === selectedKey,
		) ?? catalogs[0],
	);

	const activeKey = $derived(
		selected ? `${selected.addonId}|${selected.type}|${selected.id}` : null,
	);

	// Pills are links, so the URL only changes once SvelteKit has round-tripped
	// the load. Highlight against the URL being navigated *to* so the click
	// lands visually straight away instead of looking ignored for the length of
	// a server fetch : that dead window is what made pill clicks feel dropped.
	const targetUrl = $derived(navigating.to?.url ?? page.url);
	const pendingKey = $derived(targetUrl.searchParams.get("c") ?? activeKey);
	const pendingGenre = $derived(targetUrl.searchParams.get("g") ?? "");

	/** `?c=` for a catalog; the genre never survives a catalog switch. */
	function catalogHref(key: string): string {
		const params = new URLSearchParams(page.url.search);
		params.set("c", key);
		params.delete("g");
		return `${resolve("discover")}?${params}`;
	}

	function genreHref(value: string): string {
		const params = new URLSearchParams(page.url.search);
		if (value) {
			params.set("g", value);
		} else {
			params.delete("g");
		}
		const query = params.toString();
		return query ? `${resolve("discover")}?${query}` : resolve("discover");
	}

	// A stale `?c=` (an addon was removed, or the link is just wrong) silently
	// falls back to the first catalog above : sync the URL to match so it
	// doesn't keep naming a catalog that isn't showing.
	//
	// Never while a navigation is in flight. The addon registry is rebuilt on a
	// TTL, so a rebuild that drops a slow addon can make `find` miss for one
	// render : firing then would replace the URL the viewer is currently
	// navigating to, landing them on a catalog they did not pick.
	$effect(() => {
		if (
			catalogsReady &&
			!navigating.to &&
			selectedKey &&
			activeKey &&
			selectedKey !== activeKey
		) {
			const params = new URLSearchParams(page.url.search);
			params.set("c", activeKey);
			// A newer navigation can still supersede this one : swallow that
			// rejection, or it surfaces as an uncaught "navigation aborted".
			void goto(`?${params}`, { reset: false, replace: true }).catch(() => {
				// A newer navigation won : this URL fixup no longer applies.
			});
		}
	});

	let filtersOpen = $state(false);
	const catalogOptions = $derived(
		catalogs.map((entry) => {
			const key = `${entry.addonId}|${entry.type}|${entry.id}`;
			const label = catalogLabels.get(key) ?? entry.name;
			return {
				value: key,
				label: multipleAddons ? `${label} · ${entry.addonName}` : label,
				icon:
					entry.type === "movie"
						? FilmIcon
						: entry.type === "series"
							? TvIcon
							: LayoutGridIcon,
			};
		}),
	);

	// Only disambiguate catalog pills by addon when more than one addon supplies them.
	const multipleAddons = $derived(
		new Set(catalogs.map((entry) => entry.addonId)).size > 1,
	);

	// Cinemeta reuses one catalog name ("Popular", "New"…) for both movie and
	// series, so pill labels collide. Suffix the repeats with their type.
	const catalogLabels = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const entry of catalogs) {
			counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);
		}
		return new Map(
			catalogs.map((entry) => {
				const key = `${entry.addonId}|${entry.type}|${entry.id}`;
				if ((counts.get(entry.name) ?? 0) > 1) {
					const noun =
						entry.type === "series" ? m.common_series() : m.common_movies();
					return [key, `${entry.name} · ${noun}`];
				}
				return [key, entry.name];
			}),
		);
	});

	// The first page of catalog contents is fetched by the load from the URL's
	// own `?c=`/`?g=` and streamed down with the page, so it doesn't cost a
	// client round trip that can only start once the catalog list has landed
	// and the selection has been derived here. `null` once ready means the
	// catalog couldn't be read : the retry state below covers it.
	const filterKey = $derived(`${selectedKey ?? ""}|${genre}`);
	const cachedPage = $derived(cached?.pages?.[filterKey] ?? null);

	const firstPageStream = streamed(
		() => data.firstPage,
		null as Awaited<typeof data.firstPage>,
	);
	const firstPage = $derived(firstPageStream.current);
	let restoredFirstPage = $state<MetaPreview[] | null>(null);
	const baseMetas = $derived(
		firstPage?.metas ?? restoredFirstPage ?? cachedPage?.firstPageMetas ?? [],
	);
	const loadingFirst = $derived(
		!firstPageStream.ready && restoredFirstPage === null && cachedPage === null,
	);
	const firstPageFailed = $derived(
		firstPageStream.ready &&
			firstPage === null &&
			restoredFirstPage === null &&
			cachedPage === null,
	);

	let more = $state<MetaPreview[]>([]);
	let loadingMore = $state(false);
	let exhausted = $state(false);

	// Reset appended pages only when the active catalog / genre actually changes,
	// hydrating from the device cache when returning to a recently viewed slice.
	let activeFilterKey = $state(
		untrack(() => `${data.selectedKey ?? ""}|${data.genre ?? ""}`),
	);
	$effect(() => {
		if (filterKey !== activeFilterKey) {
			activeFilterKey = filterKey;
			restoredFirstPage = null;
			const nextOwner = owner;
			const pageCache = nextOwner
				? untrack(
						() => readDiscoverCache(nextOwner)?.pages?.[filterKey] ?? null,
					)
				: null;
			more = pageCache?.more ?? [];
			exhausted = pageCache?.exhausted ?? false;
		}
	});

	// Keep the device cache synced once fresh server streams arrive.
	$effect(() => {
		if (owner && catalogsStream.ready && catalogsStream.current.length > 0) {
			const nextCatalogs = $state.snapshot(catalogsStream.current);
			const nextOwner = owner;
			untrack(() => writeDiscoverCatalogsCache(nextOwner, nextCatalogs));
		}
	});
	$effect(() => {
		if (owner && firstPageStream.ready && firstPage !== null) {
			const nextOwner = owner;
			const key = filterKey;
			const first = $state.snapshot(firstPage.metas);
			const extra = $state.snapshot(more);
			const done = exhausted;
			untrack(() =>
				writeDiscoverPageCache(nextOwner, key, {
					firstPageMetas: first,
					more: extra,
					exhausted: done,
				}),
			);
		}
	});

	interface DiscoverSnapshot {
		key: string;
		catalogs: CachedDiscoverCatalog[];
		firstPageMetas: MetaPreview[];
		more: MetaPreview[];
		exhausted: boolean;
		scrollY: number;
	}

	export const snapshot: Snapshot<DiscoverSnapshot> = {
		capture: () => ({
			key: filterKey,
			catalogs: $state.snapshot(catalogs),
			firstPageMetas: $state.snapshot(baseMetas),
			more: $state.snapshot(more),
			exhausted,
			scrollY: captureScrollY(),
		}),
		restore: (saved) => {
			if (saved?.key !== filterKey) {
				return;
			}
			activeFilterKey = saved.key;
			restoredCatalogs = saved.catalogs ?? null;
			restoredFirstPage = saved.firstPageMetas;
			more = saved.more;
			exhausted = saved.exhausted;
			restoreScrollY(saved.scrollY);
		},
	};

	// Pages overlap when the catalog shifts between requests : a title seen on
	// page one comes back on page two, and the grid's keyed `{#each}` throws on
	// the repeat. `skip` still counts what the addon sent, not what we kept.
	const items = $derived.by(() => {
		const seen = new Set<string>();
		return [...baseMetas, ...more].filter((meta) => {
			const key = `${meta.type}:${meta.id}`;
			if (seen.has(key)) {
				return false;
			}
			seen.add(key);
			return true;
		});
	});

	async function loadMore() {
		if (!selected || loadingMore) {
			return;
		}
		loadingMore = true;
		try {
			const next = await browseCatalog({
				addonId: selected.addonId,
				type: selected.type,
				id: selected.id,
				genre: genre || undefined,
				skip: baseMetas.length + more.length,
			});
			if (next.metas.length === 0) {
				exhausted = true;
			}
			more = [...more, ...next.metas];
		} finally {
			loadingMore = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
  <div class="flex items-end justify-between gap-3">
    <div class="flex min-w-0 flex-col gap-1">
      <h1 class="text-3xl font-bold tracking-tight">{m.nav_discover()}</h1>
      <p class="truncate text-sm text-muted-foreground">
        {#if selected && activeKey}
          {catalogLabels.get(activeKey) ?? selected.name}{genre ? ` · ${genre}` : ""}
        {:else}
          {m.discover_subtitle()}
        {/if}
      </p>
    </div>
    {#if selected}
      <FilterDrawer bind:open={filtersOpen} active={Number(Boolean(genre))}>
        <ChoiceList
          title={m.discover_catalogs()}
          options={catalogOptions}
          value={pendingKey ?? ""}
          onSelect={(key) => goto(catalogHref(key))}
        />
        {#if selected.genres.length > 0}
          <ChoiceList
            title={m.discover_genres()}
            options={[
              { value: "", label: m.library_filter_all(), icon: ShapesIcon },
              ...selected.genres.map((option) => ({
                value: option,
                label: option,
                icon: genreIcon(option),
              })),
            ]}
            value={pendingGenre}
            onSelect={(value) => goto(genreHref(value))}
          />
        {/if}
      </FilterDrawer>
    {/if}
  </div>

  {#if !catalogsReady && catalogs.length === 0}
    <MediaGrid items={[]} loading skeletonCount={12} />
  {:else if catalogs.length === 0}
    <EmptyState
      icon={CompassIcon}
      title={m.discover_no_catalogs_title()}
      description={m.discover_no_catalogs_description()}
    >
      {#snippet actions()}
        <Button href={resolve("settings/addons")} variant="outline">{m.common_manage_addons()}</Button
        >
      {/snippet}
    </EmptyState>
  {:else if selected}
    {#if loadingFirst}
      <MediaGrid items={[]} loading skeletonCount={12} />
    {:else if firstPageFailed}
      <QueryError
        message={m.discover_catalog_failed()}
        onRetry={() => invalidateAll()}
      />
    {:else if items.length === 0}
      <EmptyState
        icon={CompassIcon}
        title={m.discover_catalog_empty_title()}
        description={genre
          ? m.discover_genre_empty({ genre })
          : m.discover_catalog_empty()}
      >
        {#snippet actions()}
          {#if genre}
            <Button variant="outline" href={genreHref("")}>
              {m.discover_clear_genre()}
            </Button>
          {:else}
            <Button href={resolve("settings/addons")} variant="outline"
              >{m.common_manage_addons()}</Button
            >
          {/if}
        {/snippet}
      </EmptyState>
    {:else}
      <MediaGrid {items} loading={loadingMore} skeletonCount={6} />

      {#if !exhausted && baseMetas.length > 0}
        <div class="flex justify-center pt-2">
          <Button variant="outline" disabled={loadingMore} onclick={loadMore}>
            {loadingMore ? m.common_loading() : m.discover_load_more()}
          </Button>
        </div>
      {/if}
    {/if}
  {/if}
</div>
