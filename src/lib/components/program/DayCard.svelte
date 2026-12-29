<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ClipboardPen from '@lucide/svelte/icons/clipboard-pen';
	import Maximize from '@lucide/svelte/icons/maximize-2';
	import CompletedBadge from '#lib/components/ui/CompletedBadge.svelte';
	import DaySheet from './DaySheet.svelte';
	import ExerciseList from '#lib/components/exercise/ExerciseList.svelte';
	import { countedSets, dayDone } from '#lib/domain/training/log.ts';
	import { videoSuffix } from '#lib/domain/video/video.ts';
	import { WEEKDAYS, type Day, type Week } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { setParam } from '#lib/utils/url.ts';
	import { startWorkout } from '#lib/state/workout.svelte.ts';

	type Props = { week: Week; day: Day; date: string; full?: boolean };
	let { week, day, date, full }: Props = $props();

	const session = $derived(store.db.sessions.find((s) => s.dayId === day.id));
	const completed = $derived(dayDone(store.db.sessions, day.id));
	const total = $derived(
		session
			? session.exercises.reduce((n, e) => n + countedSets(e).length, 0)
			: day.exercises.reduce((n, e) => n + e.sets.reduce((m, s) => m + s.sets, 0), 0)
	);
	const done = $derived(
		session?.exercises.flatMap((e) => e.sets).filter((s) => s.status === 'done').length ?? 0
	);

	// Finished days start folded, unless this is the only one in view.
	let toggled = $state<boolean>();
	let checkingIn = $state(false);
	const open = $derived(full || (toggled ?? !completed));
</script>

<section
	class="panel grid content-start gap-2 border p-3 {completed
		? 'border-accent'
		: 'border-transparent'}"
	aria-label="{WEEKDAYS[day.weekday]}: {day.name}"
>
	<h3>
		<button
			type="button"
			class="flex w-full cursor-pointer items-center gap-2 rounded-control p-1 text-left"
			aria-expanded={open}
			disabled={full}
			onclick={() => (toggled = !open)}
		>
			{#if !full}
				<ChevronDown size={16} class="shrink-0 text-soft {open ? '' : '-rotate-90'}" />
			{/if}
			<span class="min-w-0 flex-1">
				{day.name}
				<span class="block text-[0.8125rem] font-normal text-soft">
					{WEEKDAYS[day.weekday]}, {day.durationMin} min{videoSuffix(session)}
				</span>
			</span>
			{#if completed}
				<CompletedBadge />
			{:else}
				<span class="shrink-0 text-[0.8125rem] font-normal text-soft">
					{done}/{total} sets
				</span>
			{/if}
		</button>
	</h3>

	{#if open}<ExerciseList {week} {day} {date} {full} />{/if}

	<div class="flex flex-wrap gap-2">
		<button type="button" class="btn flex-1" onclick={() => (checkingIn = true)}>
			<ClipboardPen size={16} />Check-in
		</button>
		{#if !full}
			<button type="button" class="btn flex-1" onclick={() => setParam('day', day.id)}>
				<Maximize size={16} />Full day
			</button>
		{:else if session}
			<a href="/sessions/{session.id}" class="btn flex-1">Open logged workout</a>
		{:else if !store.isCoach}
			<button
				type="button"
				class="btn btn-primary flex-1"
				disabled={!day.exercises.length}
				onclick={() => startWorkout(day.id)}
			>
				Start workout
			</button>
		{/if}
	</div>

	{#if checkingIn}<DaySheet {day} onclose={() => (checkingIn = false)} />{/if}
</section>
