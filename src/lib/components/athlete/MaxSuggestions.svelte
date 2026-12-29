<script lang="ts">
	import { today } from '#lib/domain/date.ts';
	import { recentE1rm, suggestTrainingMax } from '#lib/domain/training/lifting.ts';
	import { LIFTS, LIFT_LABEL, type Lift } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { shown, weight } from '#lib/utils/units.ts';

	/** For the coach: training maxes worked out from what was lifted lately. */
	let { onuse }: { onuse: () => void } = $props();

	const SHARES = [90, 95, 100];
	const KEY = 'ironlog:tm-share';
	const stored = Number(localStorage.getItem(KEY));
	let share = $state(SHARES.includes(stored) ? stored : 95);

	const rows = $derived(
		LIFTS.map((lift) => {
			const estimate = recentE1rm(store.db.sessions, lift, today());
			const current = store.db.athlete.trainingMax[lift];
			const next = suggestTrainingMax(estimate, share, store.db.settings);
			return { lift, estimate, current, next };
		})
	);

	function choose(value: number) {
		share = value;
		localStorage.setItem(KEY, String(value));
	}

	function use(lift: Lift, value: number) {
		store.db.athlete.trainingMax[lift] = value;
		onuse();
	}
</script>

<section
	class="panel grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-3 overflow-x-auto"
	aria-labelledby="suggested"
>
	<h2 id="suggested">Suggested training maxes</h2>
	<label class="field max-w-xs">
		Share of the estimated 1RM
		<select class="input" value={share} onchange={(e) => choose(Number(e.currentTarget.value))}>
			{#each SHARES as value (value)}<option {value}>{value}%</option>{/each}
		</select>
	</label>
	<table class="table max-sm:text-[0.8125rem] max-sm:[&_.btn]:px-2">
		<thead>
			<tr>
				<th>Lift</th><th>
					<abbr title="Estimated one-rep max" class="no-underline">e1RM</abbr>
				</th><th>Now</th><th>Suggested</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as { lift, estimate, current, next } (lift)}
				<tr>
					<td class="whitespace-nowrap">{LIFT_LABEL[lift]}</td>
					<td class="whitespace-nowrap">{estimate ? weight(estimate) : 'No data'}</td>
					<td class="whitespace-nowrap">{weight(current)}</td>
					<td>
						{#if next === null}
							–
							<!-- Half a step apart is the same weight, written in the other unit. -->
						{:else if Math.abs(shown(next) - shown(current)) < store.db.settings.roundTo / 2}
							No change
						{:else}
							<button type="button" class="btn" onclick={() => use(lift, next)}>
								Use {weight(next)}<span class="sr-only">&nbsp;for {LIFT_LABEL[lift]}</span>
							</button>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="text-[0.8125rem] text-soft">
		From the last six weeks of the competition lifts, rounded down. Saved as soon as you use one.
	</p>
</section>
