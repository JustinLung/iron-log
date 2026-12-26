<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check-big';
	import { blockStatus } from '$lib/domain/calc';
	import { today } from '$lib/domain/date';
	import { currentWeek, dayDone } from '$lib/domain/log';
	import type { Block } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';
	import { setParams } from '$lib/url';

	let { block, weekIndex }: { block: Block; weekIndex: number } = $props();

	const current = $derived(
		blockStatus(block, today()) === 'active' ? currentWeek(block.weeks, store.db.sessions) : -1
	);
</script>

<div
	class="flex min-w-0 gap-2 overflow-x-auto p-0.5 lg:grid lg:content-start"
	role="group"
	aria-label="Week"
>
	{#each block.weeks as week, i (week.id)}
		{const done = $derived(week.days.filter((d) => dayDone(store.db.sessions, d.id)).length)}
		{const complete = $derived(week.days.length > 0 && done === week.days.length)}
		<button
			type="button"
			class="flex min-w-36 shrink-0 cursor-pointer items-center gap-2 rounded-control border border-line px-3 py-2 text-left hover:bg-raised aria-pressed:border-accent aria-pressed:bg-raised"
			aria-pressed={i === weekIndex}
			onclick={() => setParams({ week: String(i + 1), day: '' })}
		>
			<span class="min-w-0 flex-1">
				<span class="flex items-center gap-2 text-sm font-medium">
					Week {i + 1}
					{#if i === current}
						<span class="rounded-control border border-accent px-1 text-xs text-accent">
							Current
						</span>
					{/if}
				</span>
				<span class="block text-[0.8125rem] {complete ? 'font-semibold text-accent' : 'text-soft'}">
					{complete ? 'Completed' : `${done}/${week.days.length} days`}
				</span>
			</span>
			{#if complete}
				<CircleCheck size={18} class="shrink-0 text-accent" aria-hidden="true" />
			{/if}
		</button>
	{/each}
</div>
