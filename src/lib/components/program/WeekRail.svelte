<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { addDays, today, weekStart } from '#lib/domain/date.ts';
	import { currentWeek, weekProgress } from '#lib/domain/training/log.ts';
	import type { Block } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { setParams } from '#lib/utils/url.ts';

	let { block, weekIndex }: { block: Block; weekIndex: number } = $props();

	const current = $derived(currentWeek(block, today()));
</script>

<div class="grid min-w-0 content-start gap-2 overflow-y-auto p-0.5" role="group" aria-label="Week">
	{#each block.weeks as week, i (week.id)}
		{const progress = $derived(weekProgress(store.db.sessions, week))}
		{const over = $derived(addDays(weekStart(block.startDate), (i + 1) * 7) <= today())}
		<button
			type="button"
			class="flex cursor-pointer items-center gap-2 rounded-panel border border-transparent px-4 py-3 text-left hover:bg-raised aria-pressed:border-accent aria-pressed:bg-raised"
			aria-pressed={i === weekIndex}
			onclick={() => setParams({ week: String(i + 1), day: '' })}
		>
			<span class="min-w-0 flex-1">
				<span class="flex items-center gap-2 font-medium">
					Week {i + 1}
					{#if i === current}
						<span class="rounded-control bg-card px-2 text-xs text-accent">Current</span>
					{/if}
				</span>
				<span
					class="block text-[0.8125rem] {progress.complete
						? 'text-success'
						: over && progress.done
							? 'text-warning'
							: 'text-soft'}"
				>
					{progress.done}/{progress.total} days
				</span>
			</span>
			{#if progress.complete}
				<Check size={16} class="shrink-0 text-success" aria-label="Completed" />
			{/if}
		</button>
	{/each}
</div>
