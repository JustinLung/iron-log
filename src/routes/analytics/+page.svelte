<script lang="ts">
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import { shown, unit, weight } from '#lib/utils/units.ts';
	import Chart from '#lib/components/charts/Chart.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Progression from '#lib/components/charts/Progression.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import Volume from '#lib/components/charts/Volume.svelte';
	import {
		completedSessions,
		consistency,
		e1rmSeries,
		round1,
		rpeStats,
		sessionVolume,
		volumeBy
	} from '#lib/domain/training/calc.ts';
	import { formatDate, today } from '#lib/domain/date.ts';
	import { LIFTS, LIFT_LABEL } from '#lib/domain/types.ts';
	import { RANGES, rangeStart } from '#lib/utils/ranges.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { param, setParam } from '#lib/utils/url.ts';

	const SECTIONS = [
		['progression', '1RM'],
		['volume', 'Volume'],
		['perexercise', 'Exercises'],
		['rpeweek', 'RPE'],
		['consistency', 'Consistency']
	];

	const range = $derived(param('range', RANGES, '6m'));
	const from = $derived(rangeStart(range));
	const inRange = $derived(completedSessions(store.db.sessions).filter((s) => s.date >= from));

	const estimates = $derived(
		LIFTS.map((lift) => {
			const series = e1rmSeries(store.db.sessions, lift);
			const period = series.filter((p) => p.date >= from);
			return {
				lift,
				best: period.length ? Math.max(...period.map((p) => p.value)) : null,
				latest: series.at(-1)?.value ?? null,
				change: period.length > 1 ? round1(period.at(-1)!.value - period[0].value) : null
			};
		})
	);
	const byExercise = $derived(volumeBy(store, inRange, 'name').slice(0, 10));
	const byMuscle = $derived(volumeBy(store, inRange, 'muscles'));
	const rpe = $derived(rpeStats(inRange));
	const weeks = $derived([...rpe.byWeek].sort((a, b) => a.key.localeCompare(b.key)));
	const adherence = $derived(consistency(store.db, from, today()));
</script>

<BackLink />

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Analytics</h1>
	<Segmented label="Period" value={range} options={RANGES} onchange={(v) => setParam('range', v)} />
</div>

<!-- The charts stack into one long page below lg, so its sections are one tap away. -->
<nav
	aria-label="Sections"
	class="sticky top-[3.8125rem] z-[5] -mx-4 flex overflow-x-auto border-b border-line bg-paper px-4 py-1 sm:-mx-6 sm:px-6 lg:hidden"
>
	{#each SECTIONS as [id, label] (id)}
		<a href="#{id}" class="btn btn-ghost px-2" data-sveltekit-replacestate>{label}</a>
	{/each}
</nav>

<Progression picker={false} />

<section class="panel overflow-x-auto" aria-labelledby="estimates">
	<h2 id="estimates" class="mb-3">Estimated 1RM, competition lifts</h2>
	<table class="table min-w-[28rem]">
		<thead>
			<tr><th>Lift</th><th>Best in period</th><th>Latest session</th><th>Change in period</th></tr>
		</thead>
		<tbody>
			{#each estimates as row (row.lift)}
				<tr>
					<td>{LIFT_LABEL[row.lift]}</td>
					<td>{row.best === null ? 'No data' : weight(row.best)}</td>
					<td>{row.latest === null ? 'No data' : weight(row.latest)}</td>
					<td
						class={row.change === null
							? 'text-soft'
							: row.change >= 0
								? 'text-success'
								: 'text-warning'}
					>
						{row.change === null
							? 'Not enough data'
							: `${row.change > 0 ? '+' : ''}${weight(row.change)}`}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<div class="grid gap-4 xl:grid-cols-2" data-stagger>
	<Volume />
	<section class="panel grid content-start gap-3" aria-labelledby="persession">
		<h2 id="persession">Volume per session</h2>
		<Chart
			label="Volume of each logged session"
			unit={unit()}
			labels={inRange.map((s) => formatDate(s.date))}
			series={[
				{
					name: 'Volume',
					tone: 'soft',
					data: inRange.map((s) => Math.round(shown(sessionVolume(s))))
				}
			]}
		/>
	</section>
	<section class="panel grid content-start gap-3" aria-labelledby="perexercise">
		<h2 id="perexercise">Volume per exercise, top ten</h2>
		<Chart
			horizontal
			height="h-80"
			label="Volume by exercise"
			unit={unit()}
			labels={byExercise.map((r) => r.label)}
			series={[
				{
					name: 'Volume',
					tone: 'muted',
					type: 'bar',
					data: byExercise.map((r) => Math.round(shown(r.value)))
				}
			]}
		/>
	</section>
	<section class="panel grid content-start gap-3" aria-labelledby="permuscle">
		<h2 id="permuscle">Volume per muscle group</h2>
		<Chart
			horizontal
			height="h-80"
			label="Volume by primary muscle group"
			unit={unit()}
			labels={byMuscle.map((r) => r.label)}
			series={[
				{
					name: 'Volume',
					tone: 'muted',
					type: 'bar',
					data: byMuscle.map((r) => Math.round(shown(r.value)))
				}
			]}
		/>
	</section>
</div>

<div class="grid gap-4 xl:grid-cols-2" data-stagger>
	<section class="panel grid content-start gap-3" aria-labelledby="rpeweek">
		<h2 id="rpeweek">Weekly average RPE</h2>
		<p class="text-[0.8125rem] text-soft">Solid line is actual, dashed is prescribed</p>
		<Chart
			label="Weekly average prescribed and actual RPE"
			unit="RPE"
			labels={weeks.map((w) => formatDate(w.key))}
			series={[
				{ name: 'Actual', tone: 'accent', data: weeks.map((w) => w.actual) },
				{ name: 'Prescribed', tone: 'soft', dash: [6, 4], data: weeks.map((w) => w.target) }
			]}
		/>
	</section>
	<section class="panel max-h-[28rem] overflow-auto" aria-labelledby="rpeex">
		<h2 id="rpeex" class="mb-3">Average RPE per exercise</h2>
		{#if rpe.byExercise.length}
			<table class="table">
				<thead><tr><th>Exercise</th><th>Prescribed</th><th>Actual</th><th>Gap</th></tr></thead>
				<tbody>
					{#each [...rpe.byExercise].sort((a, b) => b.sets - a.sets) as row (row.key)}
						{const diff = $derived(Math.round((row.actual - row.target) * 100) / 100)}
						<tr>
							<td>{store.exercise(row.key)?.name}</td>
							<td>{row.target}</td>
							<td>{row.actual}</td>
							<td class={Math.abs(diff) >= 0.5 ? 'text-warning' : 'text-soft'}>
								{diff > 0 ? '+' : ''}{diff}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<Empty title="Log RPE on your sets to compare it with the plan." />
		{/if}
	</section>
</div>

<section class="panel grid gap-4" id="consistency" aria-labelledby="consistency-title">
	<h2 id="consistency-title">Training consistency</h2>
	<dl class="grid grid-cols-2 gap-4 sm:grid-cols-4">
		{#each [['Completed', adherence.done], ['Missed', adherence.missed], ['Sessions a week', adherence.perWeek], ['Consistency', `${adherence.percent}%`]] as [label, value] (label)}
			<div>
				<dt class="text-[0.8125rem] text-soft">{label}</dt>
				<dd class="figure">{value}</dd>
			</div>
		{/each}
	</dl>
	<Chart
		label="Completed and missed sessions per week"
		unit="sessions"
		labels={adherence.rows.map((r) => formatDate(r.week))}
		series={[
			{
				name: 'Completed',
				tone: 'muted',
				type: 'bar',
				stack: 'w',
				data: adherence.rows.map((r) => r.done)
			},
			{
				name: 'Missed',
				tone: 'ink',
				type: 'bar',
				stack: 'w',
				data: adherence.rows.map((r) => r.missed)
			}
		]}
	/>
	<p class="text-[0.8125rem] text-soft">
		Darker bars are completed, lighter bars on top are missed
	</p>
</section>

<style>
	/* Jump targets land below the header and the sections bar. */
	:global(:is(#progression, #volume, #perexercise, #rpeweek)) {
		scroll-margin-top: 8.5rem;
	}
	#consistency {
		scroll-margin-top: 7.5rem;
	}
</style>
