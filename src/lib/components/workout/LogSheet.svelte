<script lang="ts">
	import PlateCalculator from './PlateCalculator.svelte';
	import { fromUnit, toUnit } from '#lib/domain/units.ts';
	import { shown as inUnit, unit } from '#lib/utils/units.ts';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import LastTime from './LastTime.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import VelocityInputs from './VelocityInputs.svelte';
	import { rowLabel, suggestLoad, velocityLoss, velocityNotes } from '#lib/domain/training/calc.ts';
	import {
		fillPlanned,
		isSkipped,
		lastTime,
		prescribe,
		replacementOf,
		settle,
		swappedOut,
		toggleSkipped
	} from '#lib/domain/training/log.ts';
	import type { Day, LoggedSet, ProgramExercise } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	type Props = {
		day: Day;
		date: string;
		exercise: ProgramExercise;
		onclose: () => void;
	};
	let { day, date, exercise, onclose }: Props = $props();

	const name = $derived(store.exercise(exercise.exerciseId)?.name ?? 'Unknown exercise');
	const session = $derived(store.db.sessions.find((s) => s.dayId === day.id));
	const logged = $derived(session?.exercises.find((e) => e.id === `log-${exercise.id}`));
	const planned = $derived(
		prescribe(day, store.exercises, store.db.athlete, store.db.settings).find(
			(e) => e.id === `log-${exercise.id}`
		)!
	);
	const shown = $derived(logged ?? planned);
	const velocity = $derived(store.db.velocityTracking);
	const before = $derived(session?.date ?? date);
	const previous = $derived(lastTime(store.db.sessions, exercise.exerciseId, before, day.id));
	const replacement = $derived(session && logged && replacementOf(session, logged));
	let open = $state(true);
	const skipped = $derived(isSkipped(shown.sets));

	/** Opening the sheet starts nothing: the workout begins with the first thing entered. */
	function ensure() {
		const id = store.startSession(day.id);
		const target = store.db.sessions.find((s) => s.id === id)!;
		if (!target.exercises.some((e) => e.id === planned.id)) {
			target.exercises.push($state.snapshot(planned));
		}
		return target.exercises.find((e) => e.id === planned.id)!;
	}

	function edit(i: number, change: (set: LoggedSet) => void) {
		change(ensure().sets[i]);
	}

	function copyDown() {
		const sets = ensure().sets;
		for (const set of sets.slice(1)) {
			if (set.status !== 'pending') continue;
			set.weight = sets[0].weight;
			set.reps = sets[0].reps;
			settle(set, set.reps);
		}
	}

	function fillFromPlan() {
		for (const set of ensure().sets) {
			if (set.status !== 'pending') continue;
			fillPlanned(set);
			settle(set, set.reps);
		}
	}

	function fillFromLast() {
		const sets = ensure().sets;
		for (const [i, set] of sets.entries()) {
			const old = previous?.exercise.sets[i];
			if (set.status !== 'pending' || old?.status !== 'done') continue;
			set.weight = old.weight;
			set.reps = old.reps;
			settle(set, set.reps);
		}
	}
</script>

<Modal bind:open onclosed={onclose} title={name} sheet>
	<div class="grid gap-3">
		<p class="text-soft">
			{exercise.sets.map((s) => rowLabel(s, velocity)).join(', ')}
		</p>
		{#if replacement}
			<p class="text-sm text-warning">
				Swapped for {store.exerciseName(replacement.exerciseId)} in this workout.
			</p>
		{/if}
		{#if planned.coachNotes}
			<p class="text-sm whitespace-pre-line text-soft">{planned.coachNotes}</p>
		{/if}
		{#if store.exercise(exercise.exerciseId)?.equipment === 'Barbell'}
			{const next = $derived(shown.sets.find((s) => s.status === 'pending'))}
			<PlateCalculator {name} target={next?.weight ?? next?.targetWeight ?? null} />
		{/if}
		<LastTime
			exerciseId={exercise.exerciseId}
			dayId={day.id}
			date={before}
			planned={planned.sets}
		/>

		<p class="text-[0.8125rem] text-soft">
			A set counts once weight, reps and RPE are filled in. Enter 0 {unit()} for bodyweight.
		</p>
		<!-- The button column is only as wide as this exercise needs, so the fields get the rest. -->
		{const actions = $derived(
			shown.sets.length > 1 ? '[--actions:7.25rem]' : '[--actions:4.25rem]'
		)}
		<div
			class={[
				'grid gap-2 text-center text-[0.8125rem] text-soft sm:pr-[calc(var(--actions)+0.5rem)]',
				actions,
				velocity
					? 'grid-cols-5'
					: 'grid-cols-3 max-sm:gap-1.5 max-sm:pr-[calc(var(--actions)+0.375rem)]'
			]}
			aria-hidden="true"
		>
			<span>Load, {unit()}</span>
			<span>Reps</span>
			<span>RPE</span>
			{#if velocity}<span>Best m/s</span><span>Last m/s</span>{/if}
		</div>
		<ol class="grid gap-3">
			{#each shown.sets as set, i (set.id)}
				<li
					class={[
						'grid items-start gap-2',
						actions,
						velocity
							? 'grid-cols-5 sm:grid-cols-[repeat(5,minmax(0,1fr))_minmax(var(--actions),max-content)]'
							: // Narrow fields, so that a set and its buttons stay on one line on a phone.
								'grid-cols-[repeat(3,minmax(0,1fr))_minmax(var(--actions),max-content)] max-sm:gap-1.5 max-sm:[&_.input]:px-1 max-sm:[&_.input]:text-center'
					]}
				>
					<NumberInput
						label="{name} set {i + 1} load in {unit()}"
						placeholder={set.targetWeight === null ? unit() : `${inUnit(set.targetWeight)}`}
						value={set.weight === null ? null : inUnit(set.weight)}
						min={0}
						max={toUnit(1000, unit())}
						oncommit={(v) =>
							edit(i, (s) => {
								s.weight = v === null ? null : fromUnit(v, unit());
								settle(s, v);
							})}
					/>
					<NumberInput
						label="{name} set {i + 1} reps"
						placeholder={set.targetReps ? `${set.targetReps}` : '–'}
						value={set.reps}
						min={0}
						max={100}
						integer
						oncommit={(v) => edit(i, (s) => ((s.reps = v), settle(s, v)))}
					/>
					<NumberInput
						label="{name} set {i + 1} actual RPE"
						placeholder={set.targetRpe === null ? '–' : `${set.targetRpe}`}
						value={set.rpe}
						min={1}
						max={10}
						oncommit={(v) => edit(i, (s) => ((s.rpe = v), settle(s, v)))}
					/>
					{#if velocity}
						<VelocityInputs
							{set}
							label="{name} set {i + 1}"
							empty="–"
							onedit={(change) => edit(i, change)}
						/>
					{/if}
					<!-- Velocity adds two fields, which leaves a phone no room beside them. -->
					<div class={['flex justify-end gap-2', { 'col-span-full sm:col-span-1': velocity }]}>
						<!-- The tick comes first, so the last button lines up under the close button. -->
						<span class="grid h-10 w-5 place-items-center" role="status">
							{#if set.status === 'done'}
								<Check size={16} class="text-accent" aria-hidden="true" />
								<span class="sr-only">Set {i + 1} done</span>
							{/if}
						</span>
						{#if i === 0 && shown.sets.length > 1}
							<button
								type="button"
								class="btn btn-icon"
								aria-label="Copy load and reps to the sets below"
								onclick={copyDown}
							>
								<ArrowDown size={16} class="text-accent" />
							</button>
						{/if}
						{#if logged}<VideoButton
								holder={set}
								target={{ kind: 'set', sessionId: session!.id, setId: set.id }}
								comments
								label="set {i + 1} of {name}"
							/>{/if}
					</div>
					{#if set.status === 'pending'}
						{const load = $derived(
							suggestLoad(store.db.sessions, exercise.exerciseId, set, {
								date: before,
								rounding: store.db.settings,
								skip: session?.id
							})
						)}
						{#if load}
							<p class="col-span-full text-[0.8125rem] text-accent">
								Set {i + 1}: suggested {inUnit(load)}
								{unit()}
							</p>
						{/if}
					{/if}
					{#if velocity}
						{const loss = $derived(velocityLoss(set))}
						{const notes = $derived(velocityNotes(set))}
						{#if loss !== null || notes.length}
							<p class="col-span-full text-[0.8125rem] text-soft">
								{[loss !== null && `${loss}% velocity loss`, ...notes].filter(Boolean).join('. ')}
							</p>
						{/if}
					{/if}
				</li>
			{/each}
		</ol>
		<div class="flex flex-wrap gap-2">
			{#if shown.sets.some((s) => s.status === 'pending' && s.targetWeight !== null)}
				<button type="button" class="btn" onclick={fillFromPlan}>Fill from plan</button>
			{/if}
			{#if previous}
				<button type="button" class="btn" onclick={fillFromLast}>Fill from last time</button>
			{/if}
		</div>
		<textarea
			class="input field-sizing-content"
			rows="2"
			aria-label="Notes for {name}"
			placeholder="Add a note"
			value={shown.notes}
			onchange={(e) => (ensure().notes = e.currentTarget.value)}></textarea>
		{#if shown.sets.some((s) => s.status !== 'done' && !swappedOut(s))}
			<button type="button" class="btn btn-danger" onclick={() => toggleSkipped(ensure().sets)}>
				<X size={16} />{skipped ? 'Unskip exercise' : 'Skip exercise'}
			</button>
		{/if}
		{#if session}
			<a href="/sessions/{session.id}" class="btn">Open workout to finish it</a>
		{/if}
	</div>
</Modal>
