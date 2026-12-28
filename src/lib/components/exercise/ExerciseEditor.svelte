<script lang="ts">
	import { fromUnit, toUnit } from '$lib/domain/units';
	import { shown, unit } from '$lib/utils/units';
	import type { Snippet } from 'svelte';
	import Confirm from '$lib/components/ui/Confirm.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import NumberInput from '$lib/components/ui/NumberInput.svelte';
	import { resolveWeight } from '$lib/domain/calc';
	import {
		LIFTS,
		SET_TYPE_LABEL,
		type ProgramExercise,
		type SetType,
		VELOCITY_RANGE
	} from '$lib/domain/types';
	import { store, uid } from '$lib/store/db.svelte';

	type Props = {
		exercise: ProgramExercise;
		days: { id: string; name: string }[];
		dayId: string;
		first: boolean;
		last: boolean;
		onshift: (by: -1 | 1) => void;
		onmove: (dayId: string) => void;
		onremove: () => void;
		open: boolean;
		children?: Snippet;
	};
	let {
		exercise,
		days,
		dayId,
		first,
		last,
		onshift,
		onmove,
		onremove,
		open = $bindable(),
		children
	}: Props = $props();

	const def = $derived(store.exercise(exercise.exerciseId));
	const name = $derived(def?.name ?? 'Unknown exercise');
	// Percentages are taken from the training max of the lift this exercise belongs to.
	const lift = $derived(LIFTS.find((l) => l === def?.category) ?? null);
	// A target already written stays editable after tracking is switched off.
	const velocity = $derived(
		store.db.velocityTracking || exercise.sets.some((s) => s.velocity != null)
	);
	let removingRow = $state<string>();
	let confirmingRow = $state(false);
	let confirmingExercise = $state(false);

	// Reordering moves the dialog in the DOM, so it waits until the dialog has closed.
	let moving: -1 | 1 | 0 = 0;
	function shift(by: -1 | 1) {
		moving = by;
		open = false;
	}
	function moved() {
		if (moving) onshift(moving);
		moving = 0;
	}

	function addSet() {
		const last = exercise.sets.at(-1);
		exercise.sets.push({
			type: 'working',
			sets: 3,
			reps: 5,
			weight: null,
			percent: null,
			rpe: 7,
			...(last && $state.snapshot(last)),
			id: uid()
		});
	}
</script>

<Modal bind:open title={name} sheet onclosed={moved}>
	<div class="grid gap-3">
		{@render children?.()}
		{#each exercise.sets as set, i (set.id)}
			<div
				class={[
					'grid grid-cols-3 items-end gap-2 border-t border-line pt-3',
					velocity
						? 'sm:grid-cols-[minmax(0,1.5fr)_repeat(6,minmax(0,1fr))_auto]'
						: 'sm:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,1fr))_auto]'
				]}
			>
				<label class="field max-sm:col-span-3">
					Type
					<select
						class="input"
						value={set.type}
						onchange={(e) => (set.type = e.currentTarget.value as SetType)}
					>
						{#each Object.entries(SET_TYPE_LABEL) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
				<div class="field">
					Sets
					<NumberInput
						label="{name} row {i + 1} sets"
						value={set.sets}
						min={1}
						max={20}
						integer
						required
						oncommit={(v) => (set.sets = v!)}
					/>
				</div>
				<div class="field">
					Reps
					<NumberInput
						label="{name} row {i + 1} reps"
						value={set.reps}
						min={1}
						max={100}
						integer
						required
						oncommit={(v) => (set.reps = v!)}
					/>
				</div>
				<div class="field">
					{const resolved = $derived(resolveWeight(set, lift, store.db.athlete, store.db.settings))}
					Weight, {unit()}
					<NumberInput
						label="{name} row {i + 1} weight"
						value={set.percent === null && set.weight !== null ? shown(set.weight) : null}
						placeholder={set.percent === null || resolved === null ? 'Open' : `${shown(resolved)}`}
						min={0}
						max={toUnit(1000, unit())}
						oncommit={(v) => {
							set.weight = v === null ? null : fromUnit(v, unit());
							if (v !== null) set.percent = null;
						}}
					/>
				</div>
				<div class="field">
					% of max
					{#if lift}
						<NumberInput
							label="{name} row {i + 1} percent of training max"
							value={set.percent}
							min={0}
							max={120}
							oncommit={(v) => (set.percent = v)}
						/>
					{:else}
						<input
							class="input"
							disabled
							aria-label="Percentages need a squat, bench or deadlift variation"
						/>
					{/if}
				</div>
				<div class="field">
					RPE
					<NumberInput
						label="{name} row {i + 1} target RPE"
						value={set.rpe}
						min={1}
						max={10}
						oncommit={(v) => (set.rpe = v)}
					/>
				</div>
				{#if velocity}
					<div class="field">
						Target m/s
						<NumberInput
							label="{name} row {i + 1} target velocity in metres per second"
							value={set.velocity ?? null}
							{...VELOCITY_RANGE}
							oncommit={(v) => (set.velocity = v)}
						/>
					</div>
				{/if}
				<button
					type="button"
					class="btn btn-ghost btn-icon btn-danger"
					aria-label="Remove row {i + 1}"
					onclick={() => ((removingRow = set.id), (confirmingRow = true))}
				>
					<Trash size={16} />
				</button>
			</div>
		{/each}
		<button type="button" class="btn justify-self-start" onclick={addSet}>
			<Plus size={16} />Add set row
		</button>

		<div
			class="grid gap-2 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,3fr)]"
		>
			<label class="field">
				Tempo<input class="input" bind:value={exercise.tempo} placeholder="3-0-1" />
			</label>
			<div class="field">
				Rest, seconds
				<NumberInput
					label="{name} rest seconds"
					value={exercise.restSec}
					min={0}
					max={900}
					integer
					required
					oncommit={(v) => (exercise.restSec = v!)}
				/>
			</div>
			<label class="field">
				Coaching notes
				<textarea class="input field-sizing-content" rows="1" bind:value={exercise.notes}
				></textarea>
			</label>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<label class="flex items-center gap-2 text-sm text-soft">
				Session
				<select
					class="input w-auto max-w-56"
					value={dayId}
					onchange={(e) => onmove(e.currentTarget.value)}
				>
					{#each days as day (day.id)}<option value={day.id}>{day.name}</option>{/each}
				</select>
			</label>
			<button
				type="button"
				class="btn btn-ghost btn-icon"
				disabled={first}
				aria-label="Move {name} up"
				onclick={() => shift(-1)}
			>
				<ArrowUp size={16} />
			</button>
			<button
				type="button"
				class="btn btn-ghost btn-icon"
				disabled={last}
				aria-label="Move {name} down"
				onclick={() => shift(1)}
			>
				<ArrowDown size={16} />
			</button>
			<button
				type="button"
				class="btn btn-ghost btn-danger"
				onclick={() => (confirmingExercise = true)}
			>
				Remove exercise
			</button>
		</div>
		<button type="button" class="btn btn-primary justify-self-end" onclick={() => (open = false)}>
			Done
		</button>
	</div>
</Modal>

<Confirm
	bind:open={confirmingRow}
	title="Remove this set row?"
	body="The row is removed from {name}. This cannot be undone."
	action="Remove row"
	danger
	onconfirm={() => (exercise.sets = exercise.sets.filter((s) => s.id !== removingRow))}
/>
<Confirm
	bind:open={confirmingExercise}
	title="Remove {name}?"
	body="The exercise and its set rows are removed from this day. This cannot be undone."
	action="Remove exercise"
	danger
	onconfirm={onremove}
/>
