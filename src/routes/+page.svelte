<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ChartLine from '@lucide/svelte/icons/chart-line';
	import Dumbbell from '@lucide/svelte/icons/dumbbell';
	import ListTree from '@lucide/svelte/icons/list-tree';
	import Medal from '@lucide/svelte/icons/medal';
	import { shown, unit, volume, weight } from '#lib/utils/units.ts';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Progression from '#lib/components/charts/Progression.svelte';
	import UpcomingList from '#lib/components/workout/UpcomingList.svelte';
	import Volume from '#lib/components/charts/Volume.svelte';
	import {
		blockStatus,
		bodyweightTrend,
		completedSessions,
		e1rmSeries,
		meetTotal,
		round1,
		scoredMeets,
		sessionVolume
	} from '#lib/domain/training/calc.ts';
	import { addDays, formatDate, formatDayDate, today } from '#lib/domain/date.ts';
	import { currentWeek } from '#lib/domain/training/log.ts';
	import { currentBlock } from '#lib/domain/training/program.ts';
	import { LIFTS, LIFT_LABEL, type Lift } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	// The one the Blocks tab opens, when it is being trained.
	const block = $derived.by(() => {
		const listed = store.db.programs.filter((p) => !p.archived);
		const found = currentBlock(listed, today())?.block;
		return found && blockStatus(found, today()) === 'active' ? found : undefined;
	});
	const blockTitle = $derived(
		block
			? `${block.name} block, week ${currentWeek(block, today()) + 1} of ${block.weeks.length}`
			: ''
	);

	const meets = $derived(scoredMeets(store.db.competitions));

	// A phone gets one screen of tiles. Charts and history are a tap away instead of below them.
	const phone = new MediaQuery('width < 40rem');
	const tiles = $derived([
		{ href: '/calendar', label: 'Calendar', icon: CalendarDays },
		{ href: '/sessions', label: 'Sessions', icon: Dumbbell },
		{ href: '/analytics', label: 'Analytics', icon: ChartLine },
		store.isCoach
			? { href: '/blocks', label: 'Blocks', icon: ListTree }
			: { href: '/records', label: 'Records', icon: Medal }
	]);
	// Written out in full so Tailwind finds them. The colours are those of LIFT_TONE.
	const LIFT_EDGE = {
		squat: 'max-sm:border-t-accent',
		bench: 'max-sm:border-t-bench',
		deadlift: 'max-sm:border-t-ink'
	};

	/** Best of the last four weeks against the four before. */
	function liftCard(lift: Lift) {
		const series = e1rmSeries(store.db.sessions, lift);
		const best = (from: string, to: string) =>
			Math.max(0, ...series.filter((p) => p.date > from && p.date <= to).map((p) => p.value));
		const mid = addDays(today(), -28);
		return {
			lift,
			title: `${LIFT_LABEL[lift]} e1RM`,
			// A third of a phone is too narrow for "Bench press e1RM".
			shortTitle: `${lift === 'bench' ? 'Bench' : LIFT_LABEL[lift]} e1RM`,
			shortPeriod: 'vs 4 wk',
			current: best(mid, today()),
			previous: best(addDays(mid, -28), mid),
			previousLabel: 'prior 4 weeks'
		};
	}

	const cards = $derived([
		{
			lift: null,
			title: 'Competition total',
			shortTitle: 'Meet total',
			shortPeriod: 'vs last meet',
			current: meets.length ? meetTotal(meets[meets.length - 1]) : 0,
			previous: meets.length > 1 ? meetTotal(meets[meets.length - 2]) : 0,
			previousLabel: 'last meet'
		},
		...LIFTS.map(liftCard)
	]);

	// The profile weight stands in until there is a check-in.
	const { latest: weighIn, previous: earlierWeighIn } = $derived(
		bodyweightTrend(store.db.sessions, today())
	);
	const weightNow = $derived(weighIn?.value ?? store.db.athlete.bodyweight);

	const recent = $derived(completedSessions(store.db.sessions).slice(-5).reverse());
	const upcoming = $derived(store.upcoming(4));
</script>

<header class="flex flex-wrap items-end justify-between gap-4 sm:py-2">
	<div>
		{#if store.isCoach}
			<h1 class="text-2xl">{store.db.athlete.name}</h1>
			<p class="text-soft">{blockTitle || 'No active training block'}</p>
		{:else}
			<h1 class="text-2xl">{blockTitle || 'Dashboard'}</h1>
			{#if !blockTitle}<p class="text-soft">No active training block</p>{/if}
		{/if}
	</div>
	{#if store.next}
		<a href="/calendar" class="text-sm text-soft hover:text-ink max-sm:hidden">
			Next: <span class="text-ink">{store.next.name}</span>,
			{store.next.date === today() ? 'today' : formatDayDate(store.next.date)}
		</a>
	{/if}
</header>

{#snippet upcomingPanel()}
	<section class="panel" aria-labelledby="upcoming">
		<h2 id="upcoming" class="mb-2">Upcoming workouts</h2>
		<UpcomingList plans={upcoming}>
			{#snippet detail(plan)}{plan.exercises} exercises, {plan.durationMin} min{/snippet}
		</UpcomingList>
	</section>
{/snippet}

<!-- The athlete comes here to train, so their workouts come before their progress. -->
{#if phone.current}
	<section class="panel border border-line px-4 py-1" aria-label="Next workout">
		<UpcomingList plans={upcoming.slice(0, 1)}>
			{#snippet detail(plan)}{plan.exercises} exercises, {plan.durationMin} min{/snippet}
		</UpcomingList>
	</section>
{:else if !store.isCoach}
	{@render upcomingPanel()}
{/if}

<!-- Six columns on a phone: three lifts in a row, then total and body weight side by side. -->
<div class="grid grid-cols-6 gap-2 sm:grid-cols-2 sm:gap-4 xl:grid-cols-5" data-stagger>
	{#each cards as card (card.title)}
		{const change = $derived(
			card.previous && card.current
				? round1(((card.current - card.previous) / card.previous) * 100)
				: null
		)}
		<article
			class={[
				'panel grid content-start gap-2 max-sm:gap-1 max-sm:border max-sm:border-line max-sm:p-2.5',
				card.lift
					? ['max-sm:col-span-2 max-sm:border-t-2 max-sm:px-1.5', LIFT_EDGE[card.lift]]
					: 'max-sm:order-1 max-sm:col-span-3'
			]}
		>
			<h2 class="text-sm font-medium text-soft max-sm:text-[clamp(0.6875rem,3.2vw,0.8125rem)]">
				{phone.current ? card.shortTitle : card.title}
			</h2>
			<p class="figure text-[2.5rem] max-sm:text-[clamp(1.125rem,6.2vw,1.5rem)]">
				{card.current ? shown(card.current) : 'None'}{#if card.current}<span
						class="ml-1 text-base text-soft"
					>
						{unit()}
					</span>{/if}
			</p>
			<p class="text-[0.8125rem] text-soft max-sm:text-[clamp(0.6875rem,3.2vw,0.8125rem)]">
				{#if change !== null}
					<span class={change > 0 ? 'text-success' : change < 0 ? 'text-warning' : ''}>
						{change > 0 ? '+' : ''}{change}%
					</span>
					{phone.current
						? card.shortPeriod
						: `from ${weight(card.previous)}, ${card.previousLabel}`}
				{:else}
					{phone.current ? 'No history' : 'Nothing earlier to compare'}
				{/if}
			</p>
		</article>
	{/each}

	<article
		class="panel grid content-start gap-2 max-sm:order-2 max-sm:col-span-3 max-sm:gap-1 sm:col-span-2 xl:col-span-1 max-sm:border max-sm:border-line max-sm:p-3"
	>
		<h2 class="text-sm font-medium text-soft max-sm:text-[0.8125rem]">Body weight</h2>
		<p class="figure text-[2.5rem] max-sm:text-[clamp(1.125rem,6.2vw,1.5rem)]">
			{shown(weightNow)}<span class="ml-1 text-base text-soft">{unit()}</span>
		</p>
		<p class="text-[0.8125rem] text-soft">
			{#if weighIn && earlierWeighIn}
				{const diff = $derived(round1(shown(weighIn.value) - shown(earlierWeighIn.value)))}
				{diff > 0 ? '+' : ''}{diff}
				{unit()} since {formatDate(earlierWeighIn.date)}
			{:else if weighIn}
				Checked in {formatDate(weighIn.date)}
			{:else}
				{phone.current ? 'From profile' : 'From profile, no check-ins yet'}
			{/if}
		</p>
	</article>
</div>

{#if phone.current}
	<nav class="grid grid-cols-2 gap-2" aria-label="Shortcuts" data-stagger>
		{#each tiles as tile (tile.href)}
			<a
				href={tile.href}
				class="panel flex min-h-14 items-center gap-3 border border-line p-3 text-sm font-medium"
			>
				<tile.icon size={16} class="shrink-0 text-soft" aria-hidden="true" />{tile.label}
			</a>
		{/each}
	</nav>
{:else}
	<Progression />

	<div
		class={['grid gap-4', store.isCoach && 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]']}
		data-stagger
	>
		<Volume />

		{#if store.isCoach}
			{@render upcomingPanel()}
		{/if}
	</div>

	<section class="panel overflow-x-auto" aria-labelledby="recent">
		<div class="mb-3 flex items-center justify-between gap-3">
			<h2 id="recent">Recent activity</h2>
			<a href="/sessions" class="text-sm text-soft hover:text-ink">All sessions</a>
		</div>
		{#if recent.length}
			<table class="table min-w-[34rem]">
				<thead>
					<tr><th>Date</th><th>Session</th><th>Exercises</th><th>Volume</th><th>Duration</th></tr>
				</thead>
				<tbody>
					{#each recent as session (session.id)}
						<tr>
							<td class="text-soft">{formatDate(session.date)}</td>
							<td><a href="/sessions/{session.id}" class="hover:text-accent">{session.name}</a></td>
							<td>
								{session.exercises.filter((e) => e.sets.some((s) => s.status === 'done')).length}
							</td>
							<td>{volume(sessionVolume(session))}</td>
							<td>{session.durationMin} min</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<Empty title="Finish a workout and it shows up here." />
		{/if}
	</section>
{/if}
