<script lang="ts">
	import { shown, unit } from '#lib/utils/units.ts';
	import ExerciseEditor from './ExerciseEditor.svelte';
	import ExerciseRow from './ExerciseRow.svelte';
	import LastTime from '#lib/components/workout/LastTime.svelte';
	import LogSheet from '#lib/components/workout/LogSheet.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import { prescribe } from '#lib/domain/training/log.ts';
	import type { Day, Week } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	type Props = { week: Week; day: Day; date: string; full?: boolean; openId?: string };
	let { week, day, date, full, openId = $bindable() }: Props = $props();

	const session = $derived(store.db.sessions.find((s) => s.dayId === day.id));
	const planned = $derived(prescribe(day, store.exercises, store.db.athlete, store.db.settings));
	const logged = (id: string) => session?.exercises.find((e) => e.id === `log-${id}`);

	/** Finished once no set is left to do. */
	function result(id: string) {
		const sets = logged(id)?.sets;
		if (!sets?.length || sets.some((s) => s.status === 'pending')) return;
		return sets.some((s) => s.status === 'done') ? 'done' : 'skipped';
	}

	function shiftExercise(i: number, by: -1 | 1) {
		const list = day.exercises;
		[list[i], list[i + by]] = [list[i + by], list[i]];
	}

	function moveExercise(i: number, dayId: string) {
		const target = week.days.find((d) => d.id === dayId);
		if (!target || target.id === day.id) return;
		target.exercises.push(...day.exercises.splice(i, 1));
	}
</script>

<div class="divide-y divide-line">
	{#each day.exercises as exercise, i (exercise.id)}
		<div>
			<ExerciseRow
				{exercise}
				{full}
				result={result(exercise.id)}
				onclick={() => (openId = exercise.id)}
			/>
			{const filmed = $derived(
				(logged(exercise.id)?.sets ?? []).map((set, n) => ({ set, n })).filter((f) => f.set.video)
			)}
			{#if store.isCoach && filmed.length}
				{const name = $derived(store.exercise(exercise.exerciseId)?.name ?? 'Unknown exercise')}
				<div class="flex flex-wrap gap-2 pb-3">
					{#each filmed as { set, n } (set.id)}
						<VideoButton
							holder={set}
							target={{ kind: 'set', sessionId: session!.id, setId: set.id }}
							comments
							label="set {n + 1} of {name}"
							text="Video, set {n + 1}"
						/>
					{/each}
				</div>
			{/if}
			{#if store.isCoach}
				<ExerciseEditor
					{exercise}
					bind:open={
						() => openId === exercise.id, (open) => (openId = open ? exercise.id : undefined)
					}
					days={week.days}
					dayId={day.id}
					first={i === 0}
					last={i === day.exercises.length - 1}
					onshift={(by) => shiftExercise(i, by)}
					onmove={(id) => moveExercise(i, id)}
					onremove={() => day.exercises.splice(i, 1)}
				>
					{#if logged(exercise.id)}
						<p class="border-b border-line pb-3 text-sm">
							<span class="text-soft">Lifted:</span>
							{logged(exercise.id)!
								.sets.map((s) =>
									s.status === 'done'
										? `${s.weight === null ? '–' : shown(s.weight)} ${unit()} × ${s.reps ?? '–'}${s.rpe === null ? '' : ` @${s.rpe}`}`
										: s.status === 'skipped'
											? 'skipped'
											: 'to do'
								)
								.join(', ')}
						</p>
					{/if}
					<LastTime
						exerciseId={exercise.exerciseId}
						dayId={day.id}
						date={session?.date ?? date}
						planned={planned[i].sets}
					/>
				</ExerciseEditor>
			{:else if openId === exercise.id}
				<LogSheet {day} {date} {exercise} onclose={() => (openId = undefined)} />
			{/if}
		</div>
	{:else}
		<p class="py-3 text-soft">No exercises yet.</p>
	{/each}
</div>
