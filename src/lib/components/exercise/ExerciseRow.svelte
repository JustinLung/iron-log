<script lang="ts">
	import { weight as formatted } from '#lib/utils/units.ts';
	import Check from '@lucide/svelte/icons/check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { resolveWeight, rowLabel, suggestLoad } from '#lib/domain/training/calc.ts';
	import { LIFTS, SET_TYPE_LABEL, type ProgramExercise } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	type Props = {
		exercise: ProgramExercise;
		full?: boolean;
		result?: 'done' | 'skipped';
		date: string;
		onclick: () => void;
	};
	let { exercise, full, result, date, onclick }: Props = $props();

	const def = $derived(store.exercise(exercise.exerciseId));
	const lift = $derived(LIFTS.find((l) => l === def?.category) ?? null);
	/** For a set prescribed by RPE alone: what recent sets of this exercise suggest. */
	const estimate = (set: ProgramExercise['sets'][number]) =>
		suggestLoad(
			store.db.sessions,
			exercise.exerciseId,
			{ type: set.type, targetReps: set.reps, targetRpe: set.rpe, targetWeight: null },
			{ date, rounding: store.db.settings }
		);
	const TONE = { squat: 'bg-accent', bench: 'bg-bench', deadlift: 'bg-ink' };
</script>

<button
	type="button"
	class="flex w-full cursor-pointer items-center gap-3 rounded-control px-2 py-3 text-left hover:bg-raised"
	aria-haspopup="dialog"
	{onclick}
>
	<span
		class="w-1 shrink-0 self-stretch rounded-full {result || !lift ? 'bg-muted' : TONE[lift]}"
		aria-hidden="true"
	></span>
	<span class="grid min-w-0 flex-1 gap-1">
		<span class="flex items-center justify-between gap-3">
			<span
				class={[
					'min-w-0 text-sm font-medium',
					result && 'text-soft line-through',
					result === 'skipped' && 'decoration-error'
				]}
			>
				{def?.name ?? 'Unknown exercise'}
			</span>
			<span
				class={[
					'grid shrink-0 justify-items-end text-[0.8125rem] text-soft',
					result && '*:line-through',
					result === 'skipped' && '*:decoration-error'
				]}
			>
				{#each exercise.sets as set (set.id)}
					{const weight = $derived(resolveWeight(set, lift, store.db.athlete, store.db.settings))}
					<span>
						{set.type === 'working' ? '' : SET_TYPE_LABEL[set.type]}
						{rowLabel(set, store.db.velocityTracking)}
					</span>
					{#if weight !== null}<span class={result ? '' : 'text-ink'}>
							{formatted(weight)}
						</span>{:else if !result}
						{const guess = $derived(estimate(set))}
						{#if guess !== null}
							<span>
								~{formatted(guess)}
								<span class="rounded-control border border-dashed border-line px-1 text-xs">
									from e1RM
								</span>
							</span>
						{/if}
					{/if}
				{/each}
			</span>
		</span>
		{#if full}
			<span class="text-[0.8125rem] text-soft">
				Rest {exercise.restSec} s{exercise.tempo ? `, tempo ${exercise.tempo}` : ''}
			</span>
			{#if exercise.notes}<span class="text-sm whitespace-pre-line">{exercise.notes}</span>{/if}
		{/if}
	</span>
	{#if result === 'skipped'}
		<span class="shrink-0 text-[0.8125rem] text-soft">Skipped</span>
	{:else if result === 'done'}
		<Check size={16} strokeWidth={3} class="shrink-0 text-accent" aria-label="Done" />
	{:else}
		<ChevronRight size={16} class="shrink-0 text-soft" aria-hidden="true" />
	{/if}
</button>
