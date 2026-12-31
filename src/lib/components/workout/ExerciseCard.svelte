<!-- One exercise of a workout and its sets. -->
<script lang="ts">
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Plus from '@lucide/svelte/icons/plus';
	import ExercisePicker from '#lib/components/program/ExercisePicker.svelte';
	import PlateCalculator from '#lib/components/workout/PlateCalculator.svelte';
	import SetRow from '#lib/components/workout/SetRow.svelte';
	import { byAthlete, countedSets, originalOf, replacementOf } from '#lib/domain/training/log.ts';
	import type { LoggedExercise, LoggedSet, Session } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { unit } from '#lib/utils/units.ts';

	type Props = {
		session: Session;
		exercise: LoggedExercise;
		notes: string;
		/** The sets listed: swapped-out ones with nothing in them are not. */
		shownSets: LoggedSet[];
		/** Only the sets in use are unfolded on a phone. */
		phone: boolean;
		isOpen: (id: string) => boolean;
		/** The set that is next, or the one tapped on a phone. */
		focus: string | undefined;
		running: boolean;
		onshow: (id: string | undefined) => void;
		onentry: (
			set: LoggedSet,
			patch: Partial<Pick<LoggedSet, 'weight' | 'reps' | 'rpe'>>,
			typed: number | null
		) => void;
		onuse: (set: LoggedSet, load: number | null) => void;
		onskip: (set: LoggedSet) => void;
		onremove: (set: LoggedSet) => void;
		onadd: () => void;
		onswap: (exerciseId: string) => void;
		ondrop: () => void;
	};
	let {
		session,
		exercise,
		notes = $bindable(),
		shownSets,
		phone,
		isOpen,
		focus,
		running,
		onshow,
		onentry,
		onuse,
		onskip,
		onremove,
		onadd,
		onswap,
		ondrop
	}: Props = $props();

	const velocity = $derived(store.db.velocityTracking);
	const columns = $derived(
		velocity
			? 'grid-cols-5 md:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))_14rem]'
			: 'grid-cols-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_14rem]'
	);
	const name = $derived(store.exerciseName(exercise.exerciseId));
	const counted = $derived(countedSets(exercise));
	const complete_ = $derived(counted.length > 0 && counted.every((s) => s.status !== 'pending'));
	const replacement = $derived(replacementOf(session, exercise));
	const original = $derived(originalOf(session, exercise));
	const departures = $derived(
		[
			original
				? `Swapped in for ${store.exerciseName(original.exerciseId)}`
				: exercise.added && 'Added during this workout',
			replacement && `Swapped for ${store.exerciseName(replacement.exerciseId)}`
		]
			.filter(Boolean)
			.join('. ')
	);
</script>

{#if !shownSets.length && replacement}
	<p class="panel border border-line p-3 text-sm text-soft">
		{name}: swapped for {store.exerciseName(replacement.exerciseId)}
	</p>
{:else if phone && !shownSets.some((s) => isOpen(s.id))}
	<button
		type="button"
		class="panel flex min-h-14 cursor-pointer items-center justify-between gap-3 border border-line p-3 text-left"
		aria-expanded="false"
		onclick={() => onshow((shownSets.find((s) => s.status === 'pending') ?? shownSets[0])?.id)}
	>
		<span class="min-w-0 text-sm font-medium">{name}</span>
		<span class="flex shrink-0 items-center gap-2 text-[0.8125rem] text-soft">
			{#if complete_}<Check size={16} class="text-success" />{/if}
			{counted.filter((s) => s.status === 'done').length} of {counted.length}
			<ChevronDown size={16} aria-hidden="true" />
		</span>
	</button>
{:else}
	<fieldset class="panel grid min-w-0 gap-3 max-sm:p-3" aria-label={name}>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="flex items-center gap-2">
				{name}
				{#if complete_}<span class="flex items-center gap-1 text-sm font-medium text-success">
						<Check size={16} />Complete
					</span>{/if}
			</h2>
			<p class="text-[0.8125rem] text-soft">
				Rest {Math.round((exercise.restSec / 60) * 10) / 10} min{exercise.tempo
					? `, tempo ${exercise.tempo}`
					: ''}
			</p>
		</div>
		{#if departures}<p class="text-sm text-soft">{departures}</p>{/if}
		{#if store.exercise(exercise.exerciseId)?.equipment === 'Barbell'}
			{const next = $derived(exercise.sets.find((s) => s.status === 'pending'))}
			<PlateCalculator {name} target={next?.weight ?? next?.targetWeight ?? null} />
		{/if}
		{#if exercise.coachNotes}<p class="text-sm text-soft">
				Coach: {exercise.coachNotes}
			</p>{/if}

		<p class="text-[0.8125rem] text-soft">
			A set counts once weight, reps and RPE are filled in. Enter 0 {unit()} for bodyweight.
		</p>

		<!-- Visual column names only; each input already carries its own label. -->
		<div
			class={['grid gap-2 px-[calc(0.5rem+1px)] text-[0.8125rem] text-soft', columns]}
			aria-hidden="true"
		>
			<span class="max-md:hidden">Set</span>
			<span>Weight, {unit()}</span>
			<span>Reps</span>
			<span>RPE</span>
			{#if velocity}<span>Best m/s</span><span>Last m/s</span>{/if}
		</div>

		<ol class="grid gap-1">
			{#each shownSets as set, i (set.id)}
				<SetRow
					{session}
					{exercise}
					{set}
					number={i + 1}
					{name}
					{columns}
					collapsed={phone && !isOpen(set.id)}
					{running}
					current={running && set.id === focus}
					onshow={() => onshow(set.id)}
					onentry={(patch, typed) => onentry(set, patch, typed)}
					onedit={(change) => change(set)}
					onuse={(load) => onuse(set, load)}
					onskip={() => onskip(set)}
					onremove={() => onremove(set)}
				/>
			{/each}
		</ol>

		<div class="flex flex-wrap gap-2">
			{#if exercise.sets.some((s) => s.status === 'pending')}
				<ExercisePicker
					label="Swap {name} for another exercise"
					text="Swap exercise"
					icon={ArrowLeftRight}
					onpick={onswap}
				/>
			{/if}
			{#if byAthlete(exercise) && !replacement}
				<button type="button" class={['btn', !exercise.replaces && 'btn-danger']} onclick={ondrop}>
					{exercise.replaces ? 'Undo swap' : 'Remove exercise'}<span class="sr-only">
						, {name}
					</span>
				</button>
			{/if}
		</div>

		<div class="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
			<button id="add-{exercise.id}" type="button" class="btn" onclick={onadd}>
				<Plus size={16} />Add set
			</button>
			<input
				class="input"
				aria-label="Notes for {name}"
				placeholder="Notes for this exercise"
				bind:value={notes}
			/>
		</div>
	</fieldset>
{/if}
