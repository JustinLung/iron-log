<script lang="ts">
	import CategoryFields from './CategoryFields.svelte';
	import type { Athlete, Unit } from '#lib/domain/types.ts';
	import { toUnit, unitMessage } from '#lib/domain/units.ts';

	let {
		athlete = {},
		errors,
		unit = $bindable(),
		chooseUnit = false
	}: {
		/** What the fields start with. */
		athlete?: Partial<Athlete>;
		errors: Record<string, string>;
		unit: Unit;
		/** Offers the unit, where there is no saved setting yet. */
		chooseUnit?: boolean;
	} = $props();
</script>

<label class="field">
	Name<input
		class="input"
		name="name"
		maxlength="200"
		value={athlete.name}
		aria-invalid={!!errors.name}
	/><span class="text-error">
		{errors.name}
	</span>
</label>
<CategoryFields sex={athlete.sex} weightClass={athlete.weightClass} error={errors.weightClass} />
{#if chooseUnit}
	<label class="field">
		Weights in<select class="input" bind:value={unit}>
			<option value="kg">Kilograms</option><option value="lb">Pounds</option>
		</select>
	</label>
{/if}
<label class="field">
	Bodyweight, {unit}<input
		class="input"
		type="number"
		step="0.05"
		name="bodyweight"
		value={athlete.bodyweight === undefined ? undefined : toUnit(athlete.bodyweight, unit)}
	/><span class="text-error">{unitMessage(errors.bodyweight, unit)}</span>
</label>
