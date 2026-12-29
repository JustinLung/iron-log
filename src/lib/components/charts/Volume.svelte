<script lang="ts">
	import { shown, unit } from '#lib/utils/units.ts';
	import Chart from './Chart.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import { deloadWeeks, weeklyVolume, type VolumeFilter } from '#lib/domain/training/calc.ts';
	import { formatDate, today, weekStart } from '#lib/domain/date.ts';
	import { RANGES, rangeStart } from '#lib/utils/ranges.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { param, setParam } from '#lib/utils/url.ts';

	const FILTERS = [
		['total', 'Total'],
		['squat', 'Squat'],
		['bench', 'Bench'],
		['deadlift', 'Deadlift']
	] as const;

	const filter = $derived<VolumeFilter>(param('volume', FILTERS, 'total'));
	const range = $derived(param('range', RANGES, '6m'));
	const from = $derived(rangeStart(range));
	const points = $derived(
		weeklyVolume({ sessions: store.db.sessions, exercises: store.exercises }, filter).filter(
			(p) => p.date >= from
		)
	);
	const deloads = $derived(deloadWeeks(store.db.programs));
	const marked = $derived(points.map((p) => deloads.has(p.date)));
</script>

<section class="panel grid content-start gap-4" aria-labelledby="volume">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 id="volume">Weekly volume</h2>
		<Segmented
			label="Lift"
			value={filter}
			options={FILTERS}
			onchange={(v) => setParam('volume', v)}
		/>
	</div>
	<Chart
		label="Training volume per week in {unit()}"
		unit={unit()}
		{marked}
		labels={points.map((p) => formatDate(p.date))}
		series={[
			{
				name: 'Volume',
				tone: 'muted',
				type: 'bar',
				data: points.map((p) => Math.round(shown(p.value)))
			}
		]}
	/>
	<p class="text-[0.8125rem] text-soft">
		{#if marked.includes(true)}<span class="block">
				Outlined bars are planned deload weeks
			</span>{/if}
		{#if points.some((p) => p.date === weekStart(today()))}
			<span class="block">The last bar is this week, still in progress</span>
		{/if}
	</p>
</section>
