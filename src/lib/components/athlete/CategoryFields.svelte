<script lang="ts">
	import WeightClassSelect from './WeightClassSelect.svelte';
	import type { Athlete } from '#lib/domain/types.ts';

	let {
		sex = 'male',
		weightClass = '',
		error
	}: { sex?: Athlete['sex']; weightClass?: string; error?: string } = $props();

	// Follows the saved category, and the one picked in the form until it is saved.
	let picked = $derived(sex);
</script>

<label class="field">
	Scoring category<select class="input" name="sex" bind:value={picked}>
		<option value="male">Men</option><option value="female">Women</option>
	</select>
</label>
<label class="field">
	Weight class<WeightClassSelect sex={picked} value={weightClass} /><span class="text-error">
		{error}
	</span>
</label>
