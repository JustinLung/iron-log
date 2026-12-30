<script lang="ts">
	import type { Snippet } from 'svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import NextStep from '#lib/components/athlete/NextStep.svelte';
	import type { Planned } from '#lib/domain/training/calc.ts';
	import { formatDayDate } from '#lib/domain/date.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { startWorkout } from '#lib/state/workout.svelte.ts';

	let { plans, detail }: { plans: Planned[]; detail: Snippet<[Planned]> } = $props();

	const running = $derived(
		new Set(store.db.sessions.filter((s) => s.status === 'in_progress').map((s) => s.dayId))
	);
</script>

<ul class="divide-y divide-line">
	{#each plans as plan (plan.dayId)}
		{const verb = $derived(running.has(plan.dayId) ? 'Resume' : 'Start')}
		<li class="flex items-center justify-between gap-3 py-3">
			<div class="min-w-0">
				<p class="truncate text-sm font-medium">{plan.name}</p>
				<p class="text-[0.8125rem] text-soft">
					{formatDayDate(plan.date)}, {@render detail(plan)}
				</p>
			</div>
			{#if !store.isCoach}
				<button type="button" class="btn shrink-0" onclick={() => startWorkout(plan.dayId)}>
					{verb}<span class="sr-only">&nbsp;{plan.name}</span>
				</button>
			{/if}
		</li>
	{:else}
		<li>
			<Empty title="Nothing scheduled.">
				{#if store.isCoach}
					<a href="/blocks" class="btn">Open blocks</a>
				{:else}
					<NextStep />
				{/if}
			</Empty>
		</li>
	{/each}
</ul>
