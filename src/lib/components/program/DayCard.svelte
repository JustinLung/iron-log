<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ExerciseList from '#lib/components/exercise/ExerciseList.svelte';
	import { unfold } from '#lib/utils/motion.ts';
	import { dayDone, plannedDone } from '#lib/domain/training/log.ts';
	import { videoSuffix } from '#lib/domain/video/video.ts';
	import { FEELINGS, WEEKDAYS, type Day, type Week } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { setParam } from '#lib/utils/url.ts';
	import { startWorkout } from '#lib/state/workout.svelte.ts';

	// The check-in sheet is the parent's: this card moves when its day is finished.
	type Props = { week: Week; day: Day; date: string; full?: boolean; oncheckin: () => void };
	let { week, day, date, full, oncheckin }: Props = $props();

	const session = $derived(store.db.sessions.find((s) => s.dayId === day.id));
	const completed = $derived(dayDone(store.db.sessions, day.id));
	const finished = $derived(plannedDone(day, session));
	// One dot per question of the check-in, coloured by the answer.
	const TONE = { good: 'bg-success', ok: 'bg-warning', bad: 'bg-error' };

	// Undefined until folded by hand: arriving on the page has its own entrance.
	let folded = $state<boolean>();
	const open = $derived(full || !folded);
</script>

<section class="min-w-0 rounded-panel bg-card" aria-label="{WEEKDAYS[day.weekday]}: {day.name}">
	<header class="flex items-center gap-1 px-2 py-2 {open ? 'border-b border-line' : ''}">
		{#if !full}
			<button
				type="button"
				class="btn btn-ghost btn-icon shrink-0"
				aria-expanded={open}
				aria-label="Exercises of {day.name}"
				onclick={() => (folded = !folded)}
			>
				<ChevronDown
					size={16}
					class="transition-transform duration-200 {open ? '' : '-rotate-90'}"
				/>
			</button>
		{/if}
		<h3 class="min-w-0 flex-1">
			<button
				type="button"
				class="w-full cursor-pointer rounded-control px-1 text-left disabled:cursor-default"
				disabled={full}
				title={full ? undefined : 'Open day'}
				onclick={() => setParam('day', day.id)}
			>
				<span class="block">{day.name}</span>
				<span class="block text-xs font-normal text-soft">
					{WEEKDAYS[day.weekday]}, {day.durationMin} min{videoSuffix(session)}
				</span>
			</button>
		</h3>
		<button
			type="button"
			class="flex min-h-10 shrink-0 cursor-pointer items-center gap-3 rounded-control px-2 hover:bg-raised"
			aria-label="Check-in for {day.name}, {completed
				? 'completed'
				: `${finished} of ${day.exercises.length} exercises done`}"
			onclick={oncheckin}
		>
			<span class="flex gap-1" aria-hidden="true">
				{#each FEELINGS as key (key)}
					{const answer = $derived(session?.feeling?.[key])}
					<span class="size-2 rounded-full {answer ? TONE[answer] : 'bg-muted'}"></span>
				{/each}
			</span>
			<span
				class="grid size-8 place-items-center rounded-full border-2 text-xs {completed
					? 'border-success text-success'
					: 'border-line text-soft'}"
				aria-hidden="true"
			>
				{#if completed}<Check size={16} strokeWidth={3} />{:else}{finished}/{day.exercises
						.length}{/if}
			</span>
		</button>
	</header>

	{#if open}
		<div class="px-2 py-1" {@attach folded !== undefined && unfold(':scope > *')}>
			<ExerciseList {week} {day} {date} {full} />
		</div>
	{/if}

	{#if full}
		<div class="flex flex-wrap gap-2 p-3">
			{#if session}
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
	{/if}
</section>
