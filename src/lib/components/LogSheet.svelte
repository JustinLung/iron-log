<script lang="ts">
	import PlateCalculator from './PlateCalculator.svelte';
	import { fromUnit, toUnit } from '$lib/domain/units';
	import { shown as inUnit, unit } from '$lib/units';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import LastTime from './LastTime.svelte';
	import Modal from './Modal.svelte';
	import NumberInput from './NumberInput.svelte';
	import VideoButton from './VideoButton.svelte';
	import VelocityInputs from './VelocityInputs.svelte';
	import { rowLabel, suggestLoad, velocityLoss, velocityNotes } from '$lib/domain/calc';
	import { lacksWeight, lastTime, markDone, prescribe, weightError } from '$lib/domain/log';
	import type { Day, LoggedSet, ProgramExercise } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';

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
	let open = $state(true);
	/** The set last ticked without a weight to log. */
	let unweighted = $state('');
	const skipped = $derived(shown.sets.every((s) => s.status === 'skipped'));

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

	function toggle(i: number, button: HTMLElement) {
		// A rejected entry must be corrected, not silently replaced by the prescription.
		const rejected = button.closest('li')?.querySelector<HTMLElement>('[aria-invalid="true"]');
		if (rejected) return rejected.focus();
		// Checked before `edit`, so that a refused tick does not start a workout.
		const set = shown.sets[i];
		if (set.status !== 'done' && lacksWeight(set)) {
			unweighted = set.id;
			return button.closest('li')?.querySelector('input')?.focus();
		}
		edit(i, (s) => (s.status === 'done' ? (s.status = 'pending') : markDone(s)));
	}

	function copyDown() {
		const sets = ensure().sets;
		for (const set of sets.slice(1)) {
			if (set.status !== 'pending') continue;
			set.weight = sets[0].weight;
			set.reps = sets[0].reps;
		}
	}

	function fillFromLast() {
		const sets = ensure().sets;
		for (const [i, set] of sets.entries()) {
			const old = previous?.exercise.sets[i];
			if (set.status !== 'pending' || old?.status !== 'done') continue;
			set.weight = old.weight;
			set.reps = old.reps;
		}
	}
</script>

<Modal bind:open onclosed={onclose} title={name} sheet>
	<div class="grid gap-3">
		<p class="text-soft">
			{exercise.sets.map((s) => rowLabel(s, velocity)).join(', ')}
		</p>
		{#if planned.coachNotes}
			<p class="text-sm whitespace-pre-line">{planned.coachNotes}</p>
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

		<div
			class={[
				'grid gap-2 text-center text-[0.8125rem] text-soft sm:pr-36',
				velocity ? 'grid-cols-5' : 'grid-cols-3'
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
						velocity
							? 'grid-cols-5 sm:grid-cols-[repeat(5,minmax(0,1fr))_8.5rem]'
							: 'grid-cols-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_8.5rem]'
					]}
				>
					<NumberInput
						label="{name} set {i + 1} load in {unit()}"
						placeholder={set.targetWeight === null ? unit() : `${inUnit(set.targetWeight)}`}
						error={weightError(set, unweighted)}
						value={set.weight === null ? null : inUnit(set.weight)}
						min={0}
						max={toUnit(1000, unit())}
						oncommit={(v) => edit(i, (s) => (s.weight = v === null ? null : fromUnit(v, unit())))}
					/>
					<NumberInput
						label="{name} set {i + 1} reps"
						placeholder={`${set.targetReps}`}
						value={set.reps}
						min={0}
						max={100}
						integer
						oncommit={(v) => edit(i, (s) => (s.reps = v))}
					/>
					<NumberInput
						label="{name} set {i + 1} actual RPE"
						placeholder={set.targetRpe === null ? '–' : `${set.targetRpe}`}
						value={set.rpe}
						min={5}
						max={10}
						oncommit={(v) => edit(i, (s) => (s.rpe = v))}
					/>
					{#if velocity}
						<VelocityInputs
							{set}
							label="{name} set {i + 1}"
							empty="–"
							onedit={(change) => edit(i, change)}
						/>
					{/if}
					<div class="col-span-full flex justify-end gap-1 sm:col-span-1">
						{#if i === 0 && shown.sets.length > 1}
							<button
								type="button"
								class="btn btn-ghost btn-icon"
								aria-label="Copy load and reps to the sets below"
								onclick={copyDown}
							>
								<ArrowDown size={15} />
							</button>
						{/if}
						{#if logged}<VideoButton
								holder={set}
								target={{ kind: 'set', sessionId: session!.id, setId: set.id }}
								comments
								label="set {i + 1} of {name}"
							/>{/if}
						<button
							type="button"
							class="btn btn-icon {set.status === 'done' ? 'btn-primary' : ''}"
							aria-pressed={set.status === 'done'}
							aria-label="Set {i + 1} done"
							onclick={(e) => toggle(i, e.currentTarget)}
						>
							<Check size={16} />
						</button>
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
		{#if previous}
			<button type="button" class="btn justify-self-start" onclick={fillFromLast}>
				Fill from last time
			</button>
		{/if}
		<textarea
			class="input field-sizing-content"
			rows="2"
			aria-label="Notes for {name}"
			placeholder="Add a note"
			value={shown.notes}
			onchange={(e) => (ensure().notes = e.currentTarget.value)}></textarea>
		<button
			type="button"
			class="btn btn-danger"
			onclick={() => {
				const status = skipped ? 'pending' : 'skipped';
				for (const set of ensure().sets) set.status = status;
			}}
		>
			<X size={15} />{skipped ? 'Unskip exercise' : 'Skip exercise'}
		</button>
		{#if session}
			<a href="/sessions/{session.id}" class="btn btn-ghost">Open workout to finish it</a>
		{/if}
	</div>
</Modal>
