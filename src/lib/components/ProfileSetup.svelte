<script lang="ts">
	import { athleteSchema, type Unit } from '$lib/domain/types';
	import { fromUnit, unitMessage } from '$lib/domain/units';
	import { linkErrors, parseForm } from '$lib/forms';
	import { store } from '$lib/store/db.svelte';

	let errors = $state<Record<string, string>>({});
	let failure = $state('');
	let unit = $state<Unit>('kg');

	async function submit(event: SubmitEvent) {
		const result = parseForm(event, athleteSchema, (data) => ({
			...data,
			bodyweight: fromUnit(Number(data.bodyweight), unit),
			trainingMax: { squat: 0, bench: 0, deadlift: 0 }
		}));
		errors = result.errors;
		failure = '';
		if (!result.data) return;
		try {
			await store.createProfile(result.data, unit);
		} catch {
			failure = 'Your profile could not be saved. Try again.';
		}
	}
</script>

<form
	class="panel grid w-full max-w-sm gap-3 text-left"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	novalidate
>
	<h1 class="text-2xl">Set up your profile</h1>
	<p class="text-sm text-soft">
		For athletes. If you are the coach, have your account marked as coach and reload instead.
	</p>
	<label class="field">
		Name<input class="input" name="name" value={store.account?.name} /><span class="text-error">
			{errors.name}
		</span>
	</label>
	<label class="field">
		Scoring category<select class="input" name="sex">
			<option value="male">Men</option><option value="female">Women</option>
		</select>
	</label>
	<label class="field">
		Weight class<input class="input" name="weightClass" /><span class="text-error">
			{errors.weightClass}
		</span>
	</label>
	<label class="field">
		Weights in<select class="input" bind:value={unit}>
			<option value="kg">Kilograms</option><option value="lb">Pounds</option>
		</select>
	</label>
	<label class="field">
		Bodyweight, {unit}<input class="input" type="number" step="0.05" name="bodyweight" /><span
			class="text-error"
		>
			{unitMessage(errors.bodyweight, unit)}
		</span>
	</label>
	<button type="submit" class="btn btn-primary justify-center">Save profile</button>
	<p role="alert" class="text-sm text-error">{failure}</p>
</form>
