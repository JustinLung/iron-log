<script lang="ts">
	import { untrack } from 'svelte';
	import Confirm from '$lib/components/ui/Confirm.svelte';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Copy from '@lucide/svelte/icons/copy';
	import Trash from '@lucide/svelte/icons/trash-2';
	import ClipboardPen from '@lucide/svelte/icons/clipboard-pen';
	import CompletedBadge from '$lib/components/ui/CompletedBadge.svelte';
	import DaySheet from './DaySheet.svelte';
	import ExerciseList from '$lib/components/exercise/ExerciseList.svelte';
	import ExercisePicker from './ExercisePicker.svelte';
	import NumberInput from '$lib/components/ui/NumberInput.svelte';
	import { WEEKDAYS, type Day, type Week } from '$lib/domain/types';
	import { store, uid } from '$lib/store/db.svelte';

	type Props = { week: Week; day: Day; date: string; index: number };
	let { week, day, date, index }: Props = $props();

	const logged = $derived(store.db.sessions.find((s) => s.dayId === day.id));

	let deleting = $state(false);
	let checkingIn = $state(false);
	// A new, empty session opens ready to be named.
	let editing = $state(untrack(() => !day.exercises.length));
	let added = $state<string>();
	const completed = $derived(
		store.db.sessions.some((s) => s.dayId === day.id && s.status === 'completed')
	);

	/** Reordering swaps the two sessions' weekdays, so the calendar follows. */
	function shiftDay(by: -1 | 1) {
		const other = week.days[index + by];
		[day.weekday, other.weekday] = [other.weekday, day.weekday];
		[week.days[index], week.days[index + by]] = [week.days[index + by], week.days[index]];
	}

	function addExercise(exerciseId: string) {
		added = uid();
		day.exercises.push({
			id: added,
			exerciseId,
			tempo: '',
			restSec: 150,
			notes: '',
			sets: [{ id: uid(), type: 'working', sets: 3, reps: 5, weight: null, percent: null, rpe: 7 }]
		});
	}
</script>

<section class="panel grid content-start gap-3" aria-label="{WEEKDAYS[day.weekday]}: {day.name}">
	<header class="flex flex-wrap items-center gap-x-3 gap-y-1">
		<div class="min-w-0 flex-1">
			<h2 class="flex flex-wrap items-center gap-2">
				{day.name}
				{#if completed}<CompletedBadge />{/if}
			</h2>
			<p class="text-[0.8125rem] text-soft">{WEEKDAYS[day.weekday]}, {day.durationMin} min</p>
		</div>
		<button type="button" class="btn btn-ghost" onclick={() => (checkingIn = true)}>
			<ClipboardPen size={16} />Check-in
		</button>
		{#if logged}
			<a href="/sessions/{logged.id}" class="btn btn-ghost">Logged workout</a>
		{/if}
		<button
			type="button"
			class="btn btn-ghost"
			aria-expanded={editing}
			aria-label={editing ? `Done editing ${day.name}` : `Edit ${day.name}`}
			onclick={() => (editing = !editing)}
		>
			{#if editing}Done{:else}<Pencil size={16} />Edit day{/if}
		</button>
	</header>

	{#if editing}
		<div class="grid gap-2">
			<div class="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem]">
				<label class="field max-sm:col-span-2">
					Session name
					<input
						class="input"
						value={day.name}
						onchange={(e) => {
							const name = e.currentTarget.value.trim();
							if (name) day.name = name;
							else e.currentTarget.value = day.name;
						}}
					/>
				</label>
				<label class="field">
					Day
					<select
						class="input"
						value={day.weekday}
						onchange={(e) => {
							day.weekday = Number(e.currentTarget.value);
							week.days.sort((a, b) => a.weekday - b.weekday);
						}}
					>
						{#each WEEKDAYS as label, value (label)}<option {value}>{label}</option>{/each}
					</select>
				</label>
				<div class="field">
					Minutes
					<NumberInput
						label="Planned minutes"
						value={day.durationMin}
						min={10}
						max={300}
						integer
						required
						oncommit={(v) => (day.durationMin = v!)}
					/>
				</div>
			</div>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn btn-ghost btn-icon"
					disabled={index === 0}
					aria-label="Move {day.name} earlier"
					onclick={() => shiftDay(-1)}
				>
					<ArrowUp size={16} />
				</button>
				<button
					type="button"
					class="btn btn-ghost btn-icon"
					disabled={index === week.days.length - 1}
					aria-label="Move {day.name} later"
					onclick={() => shiftDay(1)}
				>
					<ArrowDown size={16} />
				</button>
				<button
					type="button"
					class="btn btn-ghost btn-icon"
					aria-label="Duplicate {day.name}"
					onclick={() => week.days.splice(index + 1, 0, store.cloneDay(day))}
				>
					<Copy size={16} />
				</button>
				<button
					type="button"
					class="btn btn-ghost btn-icon btn-danger"
					aria-label="Delete {day.name}"
					onclick={() => (deleting = true)}
				>
					<Trash size={16} />
				</button>
			</div>
		</div>
	{/if}

	<ExerciseList {week} {day} {date} full bind:openId={added} />

	<ExercisePicker label="Add an exercise to {day.name}" onpick={addExercise} />

	{#if checkingIn}<DaySheet {day} onclose={() => (checkingIn = false)} />{/if}

	<Confirm
		bind:open={deleting}
		title="Delete {day.name}?"
		body="Its exercises and sets are removed. Logged workouts are kept."
		action="Delete day"
		danger
		onconfirm={() => week.days.splice(week.days.indexOf(day), 1)}
	/>
</section>
