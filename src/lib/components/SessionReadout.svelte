<script lang="ts">
	import CheckIn from './CheckIn.svelte';
	import SetVideoButton from './SetVideoButton.svelte';
	import { SET_TYPE_LABEL, type LoggedSet, type Session } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';

	/** A logged workout for someone who may read it but not change it. */
	let { session }: { session: Session } = $props();

	const STATUS = { done: 'Done', skipped: 'Skipped', pending: 'To do' };
	const planned = (set: LoggedSet) =>
		[
			`${set.targetReps} reps`,
			set.targetWeight !== null && `at ${set.targetWeight} kg`,
			set.targetRpe !== null && `, RPE ${set.targetRpe}`
		]
			.filter(Boolean)
			.join(' ')
			.replace(' ,', ',');
	const lifted = (set: LoggedSet) =>
		set.weight === null && set.reps === null ? '–' : `${set.weight ?? '–'} kg × ${set.reps ?? '–'}`;
	const gap = (set: LoggedSet) =>
		set.rpe !== null && set.targetRpe !== null ? set.rpe - set.targetRpe : 0;
</script>

{#each session.exercises as exercise (exercise.id)}
	{const name = $derived(store.exercise(exercise.exerciseId)?.name ?? 'Unknown exercise')}
	<section class="panel grid gap-3 overflow-x-auto" aria-label={name}>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2>{name}</h2>
			<p class="text-[0.8125rem] text-soft">
				Rest {Math.round((exercise.restSec / 60) * 10) / 10} min{exercise.tempo
					? `, tempo ${exercise.tempo}`
					: ''}
			</p>
		</div>
		{#if exercise.coachNotes}<p class="text-sm text-soft">Coach: {exercise.coachNotes}</p>{/if}

		<table class="table">
			<thead>
				<tr>
					<th class="w-2/5">Set</th>
					<th>Lifted</th>
					<th>RPE</th>
					<th>Status</th>
					<th>Video</th>
				</tr>
			</thead>
			<tbody>
				{#each exercise.sets as set, i (set.id)}
					<tr>
						<td>
							<span class="font-medium">{i + 1}. {SET_TYPE_LABEL[set.type]}</span>
							<span class="text-soft">{planned(set)}</span>
							{#if Math.abs(gap(set)) >= 1}
								<span class="block text-warning">
									{Math.abs(gap(set))} RPE {gap(set) > 0 ? 'harder' : 'easier'} than planned
								</span>
							{/if}
						</td>
						<td class="whitespace-nowrap">{lifted(set)}</td>
						<td>{set.rpe ?? '–'}</td>
						<td class={set.status === 'done' ? '' : 'text-soft'}>{STATUS[set.status]}</td>
						<td>
							{#if set.video}
								<SetVideoButton {set} label="set {i + 1} of {name}" text="Watch" />
							{:else}
								<span class="text-soft">–</span>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		{#if exercise.notes}<p class="text-sm">Athlete: {exercise.notes}</p>{/if}
	</section>
{/each}

<section class="panel" aria-label="Check-in">
	<CheckIn {session} />
</section>
