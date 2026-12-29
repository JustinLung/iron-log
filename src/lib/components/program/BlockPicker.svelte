<script lang="ts">
	import { goto } from '$app/navigation';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import { formatDate } from '#lib/domain/date.ts';
	import type { Block } from '#lib/domain/types.ts';

	let { blocks, block }: { blocks: Block[]; block: Block } = $props();

	const years = $derived(Object.entries(Object.groupBy(blocks, (b) => b.startDate.slice(0, 4))));

	// Names repeat across seasons. The start date tells them apart, and is left out otherwise, as it
	// does not fit beside the weeks.
	const label = (b: Block) => {
		const name = `${b.name} (${b.weeks.length} ${b.weeks.length === 1 ? 'week' : 'weeks'})`;
		return blocks.some((other) => other.id !== b.id && other.name === b.name)
			? `${name} · ${formatDate(b.startDate, { day: 'numeric', month: 'short' })}`
			: name;
	};
</script>

<div class="relative min-w-0">
	<CalendarDays
		size={16}
		class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-accent"
		aria-hidden="true"
	/>
	<select
		class="input min-h-12 pl-10 font-medium"
		aria-label="Training block"
		value={block.id}
		onchange={(e) => goto(`/blocks/${e.currentTarget.value}`)}
	>
		{#each years as [year, items] (year)}
			<optgroup label={year}>
				{#each items ?? [] as item (item.id)}
					<option value={item.id}>{label(item)}</option>
				{/each}
			</optgroup>
		{/each}
	</select>
</div>
