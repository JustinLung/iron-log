<script lang="ts">
	import type { Athlete } from '#lib/domain/types.ts';
	import { IPF_CLASSES, isListed, selectedClass } from '#lib/domain/training/weight-classes.ts';

	let { sex, value = '' }: { sex: Athlete['sex']; value?: string } = $props();

	const selected = $derived(selectedClass(value, sex));
	const unlisted = $derived(selected && !isListed(selected, sex) ? selected : '');
</script>

<select class="input" name="weightClass" value={selected}>
	<option value="">Choose a class</option>
	{#each IPF_CLASSES[sex] as option (option.value)}
		<option value={option.value}>
			{option.value}{option.juniorOnly ? ' (sub-junior and junior)' : ''}
		</option>
	{/each}
	{#if unlisted}
		<option value={unlisted}>{unlisted} (not an IPF class)</option>
	{/if}
</select>
