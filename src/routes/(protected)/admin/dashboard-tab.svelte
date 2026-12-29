<script lang="ts">
	import BookmarkIcon from "@lucide/svelte/icons/bookmark";
	import BookmarkPlusIcon from "@lucide/svelte/icons/bookmark-plus";
	import CircleUserIcon from "@lucide/svelte/icons/circle-user";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import FilmIcon from "@lucide/svelte/icons/film";
	import FlameIcon from "@lucide/svelte/icons/flame";
	import LogInIcon from "@lucide/svelte/icons/log-in";
	import PlayIcon from "@lucide/svelte/icons/play";
	import RepeatIcon from "@lucide/svelte/icons/repeat";
	import TvIcon from "@lucide/svelte/icons/tv";
	import UserPlusIcon from "@lucide/svelte/icons/user-plus";
	import UsersIcon from "@lucide/svelte/icons/users";
	import DayBars from "#lib/admin/day-bars.svelte";
	import IconChip from "#lib/admin/icon-chip.svelte";
	import StatTile from "#lib/admin/stat-tile.svelte";
	import type {
		DayValue,
		SavedTitle,
		StatsOverview,
		TopTitle,
		WatchDays,
		WeekSplit,
	} from "#lib/admin/stats-data.js";
	import WeekSplitChart from "#lib/admin/week-split-chart.svelte";
	import * as Card from "#lib/components/ui/card/index.js";
	import { streamed } from "#lib/core/stream.svelte.js";
	import { m } from "#lib/i18n/index.js";
	import { resolve } from "$app/paths";

	let {
		overview,
		activeDays,
		signInDays,
		newAccountDays,
		watchDays,
		saveDays,
		savedTitles,
		weeks,
		topTitles,
	}: {
		overview: Promise<StatsOverview | null>;
		activeDays: Promise<DayValue[]>;
		signInDays: Promise<DayValue[]>;
		newAccountDays: Promise<DayValue[]>;
		watchDays: Promise<WatchDays>;
		saveDays: Promise<DayValue[]>;
		savedTitles: Promise<SavedTitle[]>;
		weeks: Promise<WeekSplit[]>;
		topTitles: Promise<TopTitle[]>;
	} = $props();

	const overviewStream = streamed(() => overview, null);
	const activeStream = streamed(() => activeDays, []);
	const signInStream = streamed(() => signInDays, []);
	const newAccountStream = streamed(() => newAccountDays, []);
	const watchStream = streamed<WatchDays>(() => watchDays, {
		plays: [],
		hours: [],
	});
	const saveStream = streamed(() => saveDays, []);
	const savedStream = streamed(() => savedTitles, []);
	const weekStream = streamed(() => weeks, []);
	const topStream = streamed(() => topTitles, []);

	const RANGES = [30, 90] as const;
	let range = $state<(typeof RANGES)[number]>(30);

	function lastDays(days: DayValue[]): DayValue[] {
		return days.slice(-range);
	}

	function sum(days: DayValue[]): number {
		return days.reduce((total, day) => total + day.value, 0);
	}

	const active = $derived(lastDays(activeStream.current));
	const signInsShown = $derived(lastDays(signInStream.current));
	const newAccounts = $derived(lastDays(newAccountStream.current));
	const plays = $derived(lastDays(watchStream.current.plays));
	const hours = $derived(lastDays(watchStream.current.hours));
	const saves = $derived(lastDays(saveStream.current));
</script>

{#snippet skeleton()}
  <div class="h-32 animate-pulse rounded-lg bg-muted" aria-hidden="true"></div>
{/snippet}

{#snippet ranking(ready: boolean, titles: SavedTitle[], empty: string)}
  {#if !ready}
    {@render skeleton()}
  {:else if titles.length === 0}
    <p class="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  {:else}
    {@const peak = Math.max(1, ...titles.map((title) => title.accounts))}
    <ol class="flex flex-col gap-1">
      {#each titles as title, index (title.contentId)}
        <li class="relative flex items-center gap-3 px-2 py-2 text-sm">
          <span
            aria-hidden="true"
            class="absolute inset-y-1 left-0 rounded-md bg-primary/12"
            style:width={`${(title.accounts / peak) * 100}%`}
          ></span>
          <span class="relative w-5 text-right font-semibold text-accent-label tabular-nums">{index + 1}</span>
          <a
            href={resolve(`detail/${encodeURIComponent(title.contentType)}/${encodeURIComponent(title.contentId)}`)}
            class="relative min-w-0 flex-1 truncate hover:underline"
          >
            {title.name}
          </a>
          <span class="relative shrink-0 text-xs text-muted-foreground">
            {m.admin_stats_top_accounts({ count: title.accounts })}
          </span>
        </li>
      {/each}
    </ol>
  {/if}
{/snippet}

<div class="flex flex-col gap-6">
  {#if overviewStream.current}
    {@const stats = overviewStream.current}
    <section
      aria-label={m.admin_stats_overview()}
      class="grid grid-cols-2 gap-3 lg:grid-cols-5"
    >
      <StatTile
        icon={UsersIcon}
        label={m.admin_stats_daily_active()}
        value={stats.dailyActive.current}
        comparison={stats.dailyActive}
        period={m.admin_stats_period_day()}
      />
      <StatTile
        icon={UsersIcon}
        label={m.admin_stats_weekly_active()}
        value={stats.weeklyActive.current}
        comparison={stats.weeklyActive}
        period={m.admin_stats_period_week()}
      />
      <StatTile
        icon={UsersIcon}
        label={m.admin_stats_monthly_active()}
        value={stats.monthlyActive.current}
        comparison={stats.monthlyActive}
        period={m.admin_stats_period_month()}
      />
      <StatTile
        icon={UserPlusIcon}
        label={m.admin_stats_new_accounts()}
        value={stats.newAccounts.current}
        comparison={stats.newAccounts}
        period={m.admin_stats_period_month()}
      />
      <StatTile
        icon={CircleUserIcon}
        label={m.admin_stats_total_accounts()}
        value={stats.totalAccounts}
        detail={m.admin_stats_live_sessions({ count: stats.liveSessions })}
      />
      <StatTile
        icon={PlayIcon}
        label={m.admin_stats_plays()}
        value={stats.plays.current}
        comparison={stats.plays}
        period={m.admin_stats_period_week()}
      />
      <StatTile
        icon={FilmIcon}
        label={m.admin_stats_movies()}
        value={stats.moviesPlayed.current}
        comparison={stats.moviesPlayed}
        period={m.admin_stats_period_week()}
      />
      <StatTile
        icon={TvIcon}
        label={m.admin_stats_episodes()}
        value={stats.episodesPlayed.current}
        comparison={stats.episodesPlayed}
        period={m.admin_stats_period_week()}
      />
      <StatTile
        icon={ClockIcon}
        label={m.admin_stats_hours()}
        value={stats.hoursWatched.current}
        comparison={stats.hoursWatched}
        period={m.admin_stats_period_week()}
      />
      <StatTile
        icon={BookmarkIcon}
        label={m.admin_stats_saved()}
        value={stats.titlesSaved}
        detail={m.admin_stats_saved_detail()}
      />
    </section>
  {:else if overviewStream.ready}
    <p class="text-sm text-muted-foreground">{m.shell_couldnt_load()}</p>
  {:else}
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-hidden="true">
      {#each { length: 10 }, index (index)}
        <div class="h-24 animate-pulse rounded-xl bg-muted"></div>
      {/each}
    </div>
  {/if}

  <div class="grid grid-cols-1 gap-6 xl:grid-cols-3">
    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={FlameIcon} />{m.admin_stats_top_titles()}</Card.Title>
        <Card.Description>{m.admin_stats_top_titles_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {@render ranking(topStream.ready, topStream.current, m.admin_stats_top_titles_empty())}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={BookmarkIcon} />{m.admin_stats_most_saved()}</Card.Title>
        <Card.Description>{m.admin_stats_most_saved_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {@render ranking(savedStream.ready, savedStream.current, m.admin_stats_most_saved_empty())}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={RepeatIcon} />{m.admin_stats_weeks()}</Card.Title>
        <Card.Description>{m.admin_stats_weeks_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if weekStream.ready}
          <WeekSplitChart weeks={weekStream.current} />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>
  </div>

  <div class="flex flex-wrap items-center gap-2" role="group" aria-label={m.admin_stats_range()}>
    {#each RANGES as option (option)}
      <button
        type="button"
        aria-pressed={range === option}
        onclick={() => (range = option)}
        class="rounded-full border px-3 py-1 text-sm transition-colors {range === option
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-foreground/15 text-muted-foreground hover:text-foreground'}"
      >
        {m.admin_stats_last_days({ count: option })}
      </button>
    {/each}
  </div>

  <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 2xl:grid-cols-3">
    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={UsersIcon} />{m.admin_stats_active_title()}</Card.Title>
        <Card.Description>{m.admin_stats_active_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if activeStream.ready}
          <DayBars
            days={active}
            label={m.admin_stats_active_label()}
            summary={Math.max(0, ...active.map((day) => day.value))}
            valueLabel={m.admin_chart_people()}
            barTitle={(day, label) => m.admin_stats_active_bar({ day: label, people: day.value })}
            emptyText={m.admin_stats_empty_activity()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={LogInIcon} />{m.admin_activity()}</Card.Title>
        <Card.Description>{m.admin_activity_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if signInStream.ready}
          <DayBars
            days={signInsShown}
            label={m.admin_chart_label()}
            summary={sum(signInsShown)}
            valueLabel={m.admin_sign_ins()}
            peopleLabel={m.admin_chart_people()}
            barTitle={(day, label) =>
              day.value === 0
                ? m.admin_chart_day_empty({ day: label })
                : m.admin_chart_bar({ day: label, signIns: day.value, people: day.people })}
            emptyText={m.admin_chart_empty()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={UserPlusIcon} />{m.admin_stats_new_accounts()}</Card.Title>
        <Card.Description>{m.admin_stats_new_accounts_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if newAccountStream.ready}
          <DayBars
            days={newAccounts}
            label={m.admin_stats_new_accounts_label()}
            summary={sum(newAccounts)}
            valueLabel={m.admin_stats_new_accounts()}
            barTitle={(day, label) => m.admin_stats_new_accounts_bar({ day: label, count: day.value })}
            emptyText={m.admin_stats_empty_accounts()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={PlayIcon} />{m.admin_stats_watch_title()}</Card.Title>
        <Card.Description>{m.admin_stats_watch_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if watchStream.ready}
          <DayBars
            days={plays}
            label={m.admin_stats_watch_label()}
            summary={sum(plays)}
            valueLabel={m.admin_stats_plays()}
            peopleLabel={m.admin_stats_accounts()}
            barTitle={(day, label) =>
              m.admin_stats_watch_bar({ day: label, plays: day.value, accounts: day.people })}
            emptyText={m.admin_stats_empty_watch()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={ClockIcon} />{m.admin_stats_hours()}</Card.Title>
        <Card.Description>{m.admin_stats_hours_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if watchStream.ready}
          <DayBars
            days={hours}
            label={m.admin_stats_hours()}
            summary={Math.round(sum(hours) * 10) / 10}
            valueLabel={m.admin_stats_hours()}
            peopleLabel={m.admin_stats_accounts()}
            barTitle={(day, label) => m.admin_stats_hours_bar({ day: label, hours: day.value, accounts: day.people })}
            emptyText={m.admin_stats_empty_watch()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root class="border border-foreground/10">
      <Card.Header>
        <Card.Title class="flex items-center gap-3"><IconChip icon={BookmarkPlusIcon} />{m.admin_stats_saves_title()}</Card.Title>
        <Card.Description>{m.admin_stats_saves_description()}</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if saveStream.ready}
          <DayBars
            days={saves}
            label={m.admin_stats_saved()}
            summary={sum(saves)}
            valueLabel={m.admin_stats_saved()}
            peopleLabel={m.admin_stats_accounts()}
            barTitle={(day, label) => m.admin_stats_saves_bar({ day: label, count: day.value, accounts: day.people })}
            emptyText={m.admin_stats_empty_saves()}
          />
        {:else}
          {@render skeleton()}
        {/if}
      </Card.Content>
    </Card.Root>
  </div>

</div>
