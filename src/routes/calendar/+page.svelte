<script lang="ts">
	import BackLink from '$lib/components/ui/BackLink.svelte';
	import { page } from '$app/state';
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import Empty from '$lib/components/ui/Empty.svelte';
	import {
		blockWeek,
		calendarEntries,
		splitName,
		tally,
		type CalendarEntry,
		type CalendarStatus
	} from '$lib/domain/training/calendar';
	import {
		addDays,
		formatDate,
		formatDayDate,
		parseDate,
		toIso,
		today,
		weekStart
	} from '$lib/domain/date';
	import { WEEKDAYS } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';
	import { setParam } from '$lib/utils/url';
	import { openWorkout } from '$lib/state/workout.svelte';

	const now = today();
	const entries = $derived(calendarEntries({ ...store.db, exercises: store.exercises }, now));
	const on = (date: string) => entries.get(date) ?? [];
	const weekFrom = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

	/* Month view, wider screens */
	const month = $derived.by(() => {
		const value = page.url.searchParams.get('month') ?? '';
		return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : now.slice(0, 7);
	});

	function shiftMonth(by: number) {
		const date = parseDate(`${month}-01`);
		date.setMonth(date.getMonth() + by);
		setParam('month', toIso(date).slice(0, 7));
	}

	const weeks = $derived.by(() => {
		const rows: { monday: string; dates: string[] }[] = [];
		let monday = weekStart(`${month}-01`);
		do {
			rows.push({ monday, dates: weekFrom(monday) });
			monday = addDays(monday, 7);
		} while (monday.startsWith(month));
		return rows.map((row, i) => {
			const block = blockWeek(store.db, row.monday)?.block;
			const before = i ? blockWeek(store.db, rows[i - 1].monday)?.block : undefined;
			return { ...row, starts: block && block.id !== before?.id ? block.name : '' };
		});
	});
	const shown = $derived(weeks.flatMap((w) => w.dates.flatMap(on)));
	const inMonth = $derived(shown.filter((e) => e.date.startsWith(month)));

	/** Weekdays nothing falls on get a narrow column. */
	const rest = $derived(WEEKDAYS.map((_, i) => weeks.every((w) => !on(w.dates[i]).length)));
	const columns = $derived(
		'6rem ' + rest.map((r) => (r && shown.length ? '2.25rem' : 'minmax(0,1fr)')).join(' ')
	);

	let picked = $state<string>();
	const selected = $derived(
		shown.find((e) => e.key === picked) ??
			shown.find((e) => e.date >= now && e.status !== 'done') ??
			shown.at(-1)
	);

	const summary = $derived.by(() => {
		const { done, missed, left } = tally(inMonth);
		const parts = [
			done && `${done}\u00a0done`,
			missed && `${missed}\u00a0missed`,
			left && `${left}\u00a0still\u00a0to\u00a0do`
		].filter(Boolean);
		const meet = store.db.competitions
			.filter((c) => c.status === 'upcoming' && c.date >= now)
			.sort((a, b) => a.date.localeCompare(b.date))[0];
		if (meet) {
			const days = (parseDate(meet.date).getTime() - parseDate(now).getTime()) / 864e5;
			const away = Math.round(days / 7);
			parts.push(
				`${meet.name} ${away < 1 ? 'this week' : `in ${away} ${away === 1 ? 'week' : 'weeks'}`}`
			);
		}
		return parts.join(' · ');
	});

	const score = (list: CalendarEntry[]) => {
		const { done, missed, left } = tally(list);
		return [
			done && `${done}\u00a0done`,
			missed && `${missed}\u00a0missed`,
			left && `${left}\u00a0to\u00a0do`
		]
			.filter(Boolean)
			.join(', ');
	};

	/* Week view, phones */
	const week = $derived.by(() => {
		const value = page.url.searchParams.get('week') ?? '';
		return weekStart(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : now);
	});
	const weekInfo = $derived.by(() => {
		const found = blockWeek(store.db, week);
		const label = found
			? `${found.block.name}, week ${found.number} of ${found.block.weeks.length}`
			: '';
		return [label, score(weekFrom(week).flatMap(on))].filter(Boolean).join(' · ');
	});
	const todays = $derived(
		week === weekStart(now)
			? on(now).find((e) => e.status === 'today' || e.status === 'in_progress')
			: undefined
	);
	let open = $state<string>();

	const LOOK: Record<CalendarStatus, { label: string; tone: string; card: string }> = {
		done: { label: 'Done', tone: 'text-success', card: 'border-line' },
		in_progress: { label: 'In progress', tone: 'text-accent', card: 'border-accent bg-raised' },
		today: { label: 'Today', tone: 'text-accent', card: 'border-2 border-accent bg-raised' },
		planned: { label: 'Planned', tone: 'text-soft', card: 'border-raised bg-raised' },
		missed: { label: 'Missed', tone: 'text-warning', card: 'border-dashed border-warning' },
		skipped: { label: 'Skipped', tone: 'text-warning', card: 'border-dashed border-warning' }
	};

	const card = (entry: CalendarEntry, active: boolean) => [
		'w-full cursor-pointer rounded-control border text-left hover:bg-line',
		LOOK[entry.status].card,
		entry.date === now && 'border-accent',
		active && 'bg-line! inset-ring-2 inset-ring-soft'
	];

	const dayNumber = (date: string) =>
		date.startsWith(month) ? String(parseDate(date).getDate()) : formatDate(date);
</script>

{#snippet status(entry: CalendarEntry)}
	<span class={['flex items-center gap-1 font-medium', LOOK[entry.status].tone]}>
		{#if entry.status === 'done'}<Check size={12} aria-hidden="true" />{/if}
		{#if entry.status === 'missed' || entry.status === 'skipped'}
			<CircleAlert size={12} aria-hidden="true" />
		{/if}
		{LOOK[entry.status].label}
	</span>
{/snippet}

{#snippet action(entry: CalendarEntry)}
	{#if entry.sessionId}
		<a href="/sessions/{entry.sessionId}" class="btn">
			{entry.status === 'in_progress' && !store.isCoach ? 'Resume workout' : 'Open the log'}
		</a>
	{:else if !store.isCoach}
		<button type="button" class="btn" onclick={() => openWorkout(entry.dayId!)}>
			{entry.status === 'today'
				? 'Start workout'
				: entry.status === 'missed'
					? 'Do this session today'
					: 'Start early'}
		</button>
		{#if entry.status !== 'today'}
			<p class="text-[0.8125rem] text-soft">It will be recorded under today, {formatDate(now)}</p>
		{/if}
	{/if}
{/snippet}

{#snippet exercises(entry: CalendarEntry)}
	<ul class="grid">
		{#each entry.exercises as exercise, i (i)}
			<li class="border-t border-line py-2">
				<p class="font-medium">{exercise.name}</p>
				<p class="text-soft">{exercise.sets || 'No sets logged'}</p>
			</li>
		{/each}
	</ul>
{/snippet}

<BackLink />

<div class="grid gap-4 md:hidden">
	<div class="flex items-center justify-between gap-2">
		<button
			type="button"
			class="btn btn-icon"
			aria-label="Previous week"
			onclick={() => setParam('week', addDays(week, -7))}
		>
			<ChevronLeft size={16} />
		</button>
		<div class="min-w-0 text-center">
			<h1 class="text-lg">{formatDate(week)} to {formatDate(addDays(week, 6))}</h1>
			<p class="text-[0.8125rem] text-soft">{weekInfo}</p>
		</div>
		<button
			type="button"
			class="btn btn-icon"
			aria-label="Next week"
			onclick={() => setParam('week', addDays(week, 7))}
		>
			<ChevronRight size={16} />
		</button>
	</div>
	{#if week !== weekStart(now)}
		<button type="button" class="btn" onclick={() => setParam('week', weekStart(now))}>
			Back to this week
		</button>
	{/if}

	{#if todays}
		<section class="panel grid gap-3" aria-label="Today's session">
			<p class="text-[0.8125rem] text-soft">Today, {formatDayDate(now)}</p>
			<h2 class="text-xl">{todays.name}</h2>
			{#each todays.exercises.slice(0, 2) as exercise, i (i)}
				<div>
					<p class="font-medium">{exercise.name}</p>
					<p class="text-soft">{exercise.sets}</p>
				</div>
			{/each}
			<p class="text-[0.8125rem] text-soft">
				{[
					todays.exercises.length > 2 &&
						`Plus ${todays.exercises
							.slice(2)
							.map((e) => e.name.toLowerCase())
							.join(', ')}`,
					todays.status === 'today' && `about ${todays.durationMin} min`
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
			{@render action(todays)}
		</section>
	{/if}

	<ul class="grid gap-1">
		{#each weekFrom(week) as date (date)}
			{const day = $derived(formatDate(date, { weekday: 'short', day: 'numeric' }))}
			{#each on(date) as entry (entry.key)}
				<li>
					<button
						type="button"
						class={[card(entry, open === entry.key), 'flex min-h-14 items-center gap-3 px-3 py-2']}
						aria-expanded={open === entry.key}
						onclick={() => (open = open === entry.key ? undefined : entry.key)}
					>
						<span class="w-12 flex-none text-[0.8125rem] text-soft">{day}</span>
						<span class="grid min-w-0 flex-1">
							<span class="font-medium break-words">{splitName(entry.name).title}</span>
							<span class="text-[0.8125rem] text-soft">
								{[splitName(entry.name).rank, entry.headline].filter(Boolean).join(' · ')}
							</span>
						</span>
						<span class="text-[0.8125rem]">{@render status(entry)}</span>
					</button>
					{#if open === entry.key}
						<div class="grid gap-2 px-3 py-2">
							{@render exercises(entry)}
							{@render action(entry)}
						</div>
					{/if}
				</li>
			{:else}
				<li class="flex gap-3 px-3 py-1 text-[0.8125rem] text-soft">
					<span class="w-12">{day}</span><span>Rest</span>
				</li>
			{/each}
		{/each}
	</ul>
</div>

<div class="hidden flex-wrap items-end justify-between gap-3 md:flex">
	<div class="min-w-0">
		<h1 class="text-2xl">{formatDate(`${month}-01`, { month: 'long', year: 'numeric' })}</h1>
		<p class="text-soft">{summary}</p>
	</div>
	<div class="flex gap-2">
		<button
			type="button"
			class="btn btn-icon"
			aria-label="Previous month"
			onclick={() => shiftMonth(-1)}
		>
			<ChevronLeft size={16} />
		</button>
		<button
			type="button"
			class="btn"
			onclick={() => {
				picked = undefined;
				setParam('month', now.slice(0, 7));
			}}
		>
			Today
		</button>
		<button
			type="button"
			class="btn btn-icon"
			aria-label="Next month"
			onclick={() => shiftMonth(1)}
		>
			<ChevronRight size={16} />
		</button>
	</div>
</div>

<div class="hidden flex-wrap items-start gap-5 md:flex">
	<div class="min-w-0 flex-[999_1_38rem] overflow-x-auto p-1">
		<div class="grid min-w-[36rem] gap-2">
			<div
				class="grid gap-2 text-[0.8125rem] text-soft"
				style:grid-template-columns={columns}
				aria-hidden="true"
			>
				<p>Week</p>
				{#each WEEKDAYS as day, i (day)}
					<p class={[rest[i] && 'text-center']}>{rest[i] ? day.slice(0, 3) : day}</p>
				{/each}
			</div>
			{#each weeks as { monday, dates, starts } (monday)}
				{const found = $derived(blockWeek(store.db, monday))}
				{#if starts}
					<p class="mt-2 border-t border-line pt-2 text-sm font-medium">{starts} block</p>
				{/if}
				<div class="grid gap-2" style:grid-template-columns={columns}>
					<div class="pt-2">
						<p class="font-medium">
							{found ? `Week ${found.number}` : formatDate(monday)}
						</p>
						<p class="mt-1 text-[0.8125rem] text-soft">{score(dates.flatMap(on))}</p>
					</div>
					{#each dates as date (date)}
						<div class="grid min-w-0 auto-rows-fr gap-2">
							{#each on(date) as entry (entry.key)}
								<button
									type="button"
									class={[card(entry, selected?.key === entry.key), 'grid min-h-24 px-2 py-2']}
									style="align-content: start"
									aria-pressed={selected?.key === entry.key}
									onclick={() => (picked = entry.key)}
								>
									<span class="flex flex-wrap justify-between gap-x-2 text-[0.8125rem]">
										<span class="text-soft">
											<span class="sr-only">{formatDayDate(date)}</span>
											<span aria-hidden="true">{dayNumber(date)}</span>
										</span>
										{@render status(entry)}
									</span>
									<span class="mt-1 text-sm leading-snug font-medium break-words">
										{splitName(entry.name).title}
										<span class="sr-only">{splitName(entry.name).rank}</span>
									</span>
									<span class="text-base font-medium">{entry.headline}</span>
								</button>
							{:else}
								<p
									class={[
										'pt-2 text-center text-[0.8125rem]',
										date === now ? 'font-medium text-accent' : 'text-soft'
									]}
								>
									{dayNumber(date)}
								</p>
							{/each}
						</div>
					{/each}
				</div>
			{/each}
			<p class="mt-1 text-[0.8125rem] text-soft">
				Logged sessions show the top set you lifted; planned ones show the target
			</p>
		</div>
	</div>

	{#if selected}
		<aside class="panel flex-[1_1_18rem]" aria-label="Selected session">
			<div class="grid gap-3">
				<div>
					<p class="text-[0.8125rem] text-soft">{formatDayDate(selected.date)}</p>
					<h2 class="text-xl">{selected.name}</h2>
					<div class="mt-1 flex gap-2 text-[0.8125rem] text-soft">
						{@render status(selected)}
						{#if selected.status === 'today' || selected.status === 'planned'}
							<span>About {selected.durationMin} min</span>
						{:else if selected.status === 'done'}
							<span>{selected.durationMin} min</span>
						{/if}
					</div>
				</div>
				{@render exercises(selected)}
				{@render action(selected)}
			</div>
		</aside>
	{/if}
</div>

{#if !inMonth.length}
	<div class="panel max-md:hidden">
		<Empty title="No training planned or logged this month.">
			<a href="/programs" class="btn">Open programs</a>
		</Empty>
	</div>
{/if}
