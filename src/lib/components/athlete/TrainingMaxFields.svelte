<script lang="ts">
	import { LIFTS, type Athlete, type Unit } from '#lib/domain/types.ts';
	import { toUnit, unitMessage } from '#lib/domain/units.ts';

	let {
		legend,
		max,
		errors,
		unit,
		disabled = false
	}: {
		legend: string;
		/** Saved maxes in kg. Without them the fields start at zero. */
		max?: Athlete['trainingMax'];
		errors: Record<string, string>;
		unit: Unit;
		disabled?: boolean;
	} = $props();

	const LABEL = { squat: 'Squat', bench: 'Bench', deadlift: 'Deadlift' };
</script>

<fieldset class="grid grid-cols-3 gap-3 sm:col-span-2" {disabled}>
	<legend class="mb-2 text-sm">{legend}</legend>
	{#each LIFTS as lift (lift)}
		<label class="field">
			{LABEL[lift]}<input
				class="input"
				type="number"
				step="0.5"
				name={lift}
				value={max ? toUnit(max[lift], unit) : 0}
			/><span class="text-error">{unitMessage(errors[`trainingMax.${lift}`], unit)}</span>
		</label>
	{/each}
</fieldset>
