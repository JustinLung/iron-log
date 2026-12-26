<script lang="ts">
	import MaxSuggestions from '$lib/components/MaxSuggestions.svelte';
	import { keep, unitMessage } from '$lib/domain/units';
	import { shown, unit } from '$lib/units';
	import CoachLinks from '$lib/components/CoachLinks.svelte';
	import { athleteSchema } from '$lib/domain/types';
	import { linkErrors, parseForm } from '$lib/forms';
	import { store } from '$lib/store/db.svelte';

	let errors = $state<Record<string, string>>({});
	let saved = $state(false);
	const athlete = $derived(store.db.athlete);

	const typed = (value: FormDataEntryValue, kg: number) => keep(Number(value), kg, unit());

	function submit(event: SubmitEvent) {
		// Disabled fields are not submitted, so what this role may not change stays as it is.
		const result = parseForm(event, athleteSchema, (data) =>
			store.isCoach
				? {
						...athlete,
						trainingMax: {
							squat: typed(data.squat, athlete.trainingMax.squat),
							bench: typed(data.bench, athlete.trainingMax.bench),
							deadlift: typed(data.deadlift, athlete.trainingMax.deadlift)
						}
					}
				: {
						name: data.name,
						sex: data.sex,
						weightClass: data.weightClass,
						bodyweight: typed(data.bodyweight, athlete.bodyweight),
						trainingMax: athlete.trainingMax
					}
		);
		errors = result.errors;
		saved = !!result.data;
		if (result.data) store.db.athlete = result.data;
	}
</script>

<h1 class="text-2xl">Profile</h1>
<form
	class="panel grid max-w-2xl gap-3 sm:grid-cols-2"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	oninput={() => (saved = false)}
	novalidate
>
	<fieldset class="contents" disabled={store.isCoach}>
		<label class="field">
			Name<input class="input" name="name" value={athlete.name} aria-invalid={!!errors.name} /><span
				class="text-error"
			>
				{errors.name}
			</span>
		</label>
		<label class="field">
			Scoring category<select class="input" name="sex" value={athlete.sex}>
				<option value="male">Men</option><option value="female">Women</option>
			</select>
		</label>
		<label class="field">
			Weight class<input class="input" name="weightClass" value={athlete.weightClass} /><span
				class="text-error"
			>
				{errors.weightClass}
			</span>
		</label>
		<label class="field">
			Bodyweight, {unit()}<input
				class="input"
				type="number"
				step="0.05"
				name="bodyweight"
				value={shown(athlete.bodyweight)}
			/><span class="text-error">{unitMessage(errors.bodyweight, unit())}</span>
		</label>
	</fieldset>
	<fieldset class="grid grid-cols-3 gap-3 sm:col-span-2" disabled={!store.isCoach}>
		<legend class="mb-2 text-sm">
			Training max in {unit()}, used for percentage prescriptions{store.isCoach
				? ''
				: '. Set by your coach'}
		</legend>
		<label class="field">
			Squat<input
				class="input"
				type="number"
				step="0.5"
				name="squat"
				value={shown(athlete.trainingMax.squat)}
			/><span class="text-error">{unitMessage(errors['trainingMax.squat'], unit())}</span>
		</label>
		<label class="field">
			Bench<input
				class="input"
				type="number"
				step="0.5"
				name="bench"
				value={shown(athlete.trainingMax.bench)}
			/><span class="text-error">{unitMessage(errors['trainingMax.bench'], unit())}</span>
		</label>
		<label class="field">
			Deadlift<input
				class="input"
				type="number"
				step="0.5"
				name="deadlift"
				value={shown(athlete.trainingMax.deadlift)}
			/><span class="text-error">{unitMessage(errors['trainingMax.deadlift'], unit())}</span>
		</label>
	</fieldset>
	<div class="flex items-center gap-3 sm:col-span-2">
		<button type="submit" class="btn btn-primary">Save profile</button>
		<p role="status" class="text-sm text-success">{saved ? 'Profile saved.' : ''}</p>
	</div>
</form>

{#if store.isCoach}
	<MaxSuggestions onuse={() => (saved = false)} />
{/if}

{#if store.remote && !store.isCoach}
	<CoachLinks />
{/if}
