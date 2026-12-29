<script lang="ts">
	import { shown as inUnit, unit } from '#lib/utils/units.ts';
	import Chart from './Chart.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import LegendLine from '#lib/icons/legend-line.svg?component';
	import { deloadWeeks, weeklyE1rm } from '#lib/domain/training/calc.ts';
	import { formatDate } from '#lib/domain/date.ts';
	import { LIFT_LABEL, LIFT_TONE } from '#lib/domain/types.ts';
	import { RANGES, rangeStart } from '#lib/utils/ranges.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { param, setParam } from '#lib/utils/url.ts';

	// Each lift has its own dash pattern, so the lines do not rely on colour.
	const LINES = [
		['squat', LIFT_LABEL.squat, LIFT_TONE.squat, undefined],
		['bench', LIFT_LABEL.bench, LIFT_TONE.bench, [8, 4]],
		['deadlift', LIFT_LABEL.deadlift, LIFT_TONE.deadlift, [2, 3]],
		['total', 'Total', 'soft', [12, 4, 2, 4]]
	] as const;

	// Pages that place the period picker in their own header turn this one off.
	let { picker = true }: { picker?: boolean } = $props();

	const range = $derived(param('range', RANGES, '6m'));
	// Total is off by default: on one axis it flattens the three lifts.
	let shown = $state({ squat: true, bench: true, deadlift: true, total: false });
	const from = $derived(rangeStart(range));
	const rows = $derived(weeklyE1rm(store.db.sessions).filter((r) => r.week >= from));
	const deloads = $derived(deloadWeeks(store.db.programs));
	const marked = $derived(rows.map((r) => deloads.has(r.week)));
</script>

<section class="panel grid gap-4" aria-labelledby="progression">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 id="progression">Estimated 1RM</h2>
		{#if picker}
			<Segmented
				label="Period"
				value={range}
				options={RANGES}
				onchange={(v) => setParam('range', v)}
			/>
		{/if}
	</div>
	<div class="flex flex-wrap gap-1" role="group" aria-label="Lines shown">
		{#each LINES as [key, label, tone, dash] (key)}
			<button
				type="button"
				class="toggle btn btn-ghost aria-pressed:text-ink"
				aria-pressed={shown[key]}
				onclick={() => (shown[key] = !shown[key])}
			>
				<LegendLine stroke="var(--color-{tone})" stroke-dasharray={dash?.join(' ')} />{label}
			</button>
		{/each}
	</div>
	<Chart
		label="Weekly estimated one-rep max by lift"
		unit={unit()}
		{marked}
		labels={rows.map((r) => formatDate(r.week))}
		series={LINES.filter(([key]) => shown[key]).map(([key, name, tone, dash]) => ({
			name,
			tone,
			dash,
			data: rows.map((r) => {
				const value = r[key];
				return value === undefined ? null : inUnit(value);
			})
		}))}
	/>
	{#if marked.includes(true)}
		<p class="text-[0.8125rem] text-soft">Dashed verticals are planned deload weeks</p>
	{/if}
</section>
