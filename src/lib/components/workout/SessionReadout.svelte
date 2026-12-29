<script lang="ts">
	import { shown, unit } from '#lib/utils/units.ts';
	import { targetLabel, velocityLoss, velocityNotes } from '#lib/domain/training/calc.ts';
	import { originalOf, replacementOf, swappedOut } from '#lib/domain/training/log.ts';
	import CheckIn from './CheckIn.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import {
		SET_TYPE_LABEL,
		type LoggedExercise,
		type LoggedSet,
		type Session
	} from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	/** A logged workout for someone who may read it but not change it. */
	let { session }: { session: Session } = $props();

	const STATUS = { done: 'Done', skipped: 'Skipped', pending: 'To do' };
	const lifted = (set: LoggedSet) =>
		set.weight === null && set.reps === null
			? '–'
			: `${set.weight === null ? '–' : shown(set.weight)} ${unit()} × ${set.reps ?? '–'}`;
	// Also shown after tracking is switched off, so that what was logged stays readable.
	const velocity = $derived(
		store.db.velocityTracking ||
			session.exercises.some((e) =>
				e.sets.some((s) => s.velocity != null || s.lastVelocity != null)
			)
	);
	/** How the athlete departed from the plan, for this exercise. */
	const changes = (exercise: LoggedExercise) => {
		const original = originalOf(session, exercise);
		const replacement = replacementOf(session, exercise);
		return [
			original && `Swapped in by the athlete for ${store.exerciseName(original.exerciseId)}`,
			exercise.added && 'Added by the athlete',
			replacement && `Swapped by the athlete for ${store.exerciseName(replacement.exerciseId)}`
		]
			.filter(Boolean)
			.join('. ');
	};
	const gap = (set: LoggedSet) =>
		set.rpe !== null && set.targetRpe !== null ? set.rpe - set.targetRpe : 0;
</script>

{#each session.exercises as exercise (exercise.id)}
	{const name = $derived(store.exerciseName(exercise.exerciseId))}
	{const change = $derived(changes(exercise))}
	<!-- A column of dashes only squeezes the set targets on a phone. -->
	{const filmed = $derived(exercise.sets.some((s) => s.video))}
	<section class="panel grid gap-3 overflow-x-auto" aria-label={name}>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2>{name}</h2>
			<p class="text-[0.8125rem] text-soft">
				Rest {Math.round((exercise.restSec / 60) * 10) / 10} min{exercise.tempo
					? `, tempo ${exercise.tempo}`
					: ''}
			</p>
		</div>
		{#if change}<p class="text-sm text-warning">{change}</p>{/if}
		{#if exercise.coachNotes}<p class="text-sm text-soft">Coach: {exercise.coachNotes}</p>{/if}

		<table class="table">
			<thead>
				<tr>
					<th class="w-2/5">Set</th>
					<th>Lifted</th>
					<th>RPE</th>
					{#if velocity}<th>Best / last m/s</th>{/if}
					<th>Status</th>
					{#if filmed}<th>Video</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each exercise.sets as set, i (set.id)}
					<tr>
						<td>
							<span class="font-medium whitespace-nowrap">{i + 1}. {SET_TYPE_LABEL[set.type]}</span>
							<span class="text-soft max-sm:block">{targetLabel(set, velocity, unit())}</span>
							{#if Math.abs(gap(set)) >= 1}
								<span class="block text-warning">
									{Math.abs(gap(set))} RPE {gap(set) > 0 ? 'harder' : 'easier'} than planned
								</span>
							{/if}
							{#if velocity}
								{#each velocityNotes(set) as note (note)}
									<span class="block text-warning">{note}</span>
								{/each}
							{/if}
						</td>
						<td class="whitespace-nowrap">{lifted(set)}</td>
						<td>{set.rpe ?? '–'}</td>
						{#if velocity}
							{const loss = $derived(velocityLoss(set))}
							<td class="whitespace-nowrap">
								{set.velocity ?? '–'} / {set.lastVelocity ?? '–'}
								{#if loss !== null}<span class="block text-soft">{loss}% loss</span>{/if}
							</td>
						{/if}
						<td class={set.status === 'done' ? '' : 'text-soft'}>
							{swappedOut(set) ? 'Swapped' : STATUS[set.status]}
						</td>
						{#if filmed}
							<td>
								{#if set.video}
									<VideoButton
										holder={set}
										target={{ kind: 'set', sessionId: session.id, setId: set.id }}
										comments
										label="set {i + 1} of {name}"
										text="Watch"
									/>
								{:else}
									<span class="text-soft">–</span>
								{/if}
							</td>
						{/if}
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
