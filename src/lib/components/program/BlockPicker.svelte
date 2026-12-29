<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { blockStatus } from '#lib/domain/training/calc.ts';
	import { formatDate, today } from '#lib/domain/date.ts';
	import type { Block } from '#lib/domain/types.ts';
	import { setParams } from '#lib/utils/url.ts';

	let { blocks, block }: { blocks: Block[]; block: Block } = $props();

	const index = $derived(blocks.findIndex((b) => b.id === block.id));
	const years = $derived(Object.entries(Object.groupBy(blocks, (b) => b.startDate.slice(0, 4))));
	const STATUS = { planned: 'Planned', active: 'Active', completed: 'Completed' };

	// Names repeat across seasons, so every option carries its start date.
	const label = (b: Block) =>
		`${b.name} · ${formatDate(b.startDate, { day: 'numeric', month: 'short' })} · ${b.weeks.length} wk${blockStatus(b, today()) === 'active' ? ' · Active' : ''}`;
	// A new week 1 for the new block, otherwise week 3 would carry over.
	const go = (id: string) => setParams({ block: id, week: '', day: '' });
</script>

<div
	class="flex w-full min-w-0 items-center gap-1 sm:w-auto"
	role="group"
	aria-label="Training block"
>
	<button
		type="button"
		class="btn btn-ghost btn-icon shrink-0"
		aria-label="Previous block"
		disabled={index <= 0}
		onclick={() => go(blocks[index - 1].id)}
	>
		<ChevronLeft size={16} />
	</button>
	<select
		class="input w-0 min-w-0 flex-1 font-medium sm:w-auto sm:min-w-72"
		aria-label="Block, {STATUS[blockStatus(block, today())]}"
		value={block.id}
		onchange={(e) => go(e.currentTarget.value)}
	>
		{#each years as [year, items] (year)}
			<optgroup label={year}>
				{#each items ?? [] as item (item.id)}
					<option value={item.id}>{label(item)}</option>
				{/each}
			</optgroup>
		{/each}
	</select>
	<button
		type="button"
		class="btn btn-ghost btn-icon shrink-0"
		aria-label="Next block"
		disabled={index >= blocks.length - 1}
		onclick={() => go(blocks[index + 1].id)}
	>
		<ChevronRight size={16} />
	</button>
</div>
