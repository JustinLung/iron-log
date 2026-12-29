<script lang="ts">
	import MaxSuggestions from '#lib/components/athlete/MaxSuggestions.svelte';
	import AthleteFields from '#lib/components/athlete/AthleteFields.svelte';
	import TrainingMaxFields from '#lib/components/athlete/TrainingMaxFields.svelte';
	import { keep } from '#lib/domain/units.ts';
	import { unit } from '#lib/utils/units.ts';
	import CoachLinks from '#lib/components/account/CoachLinks.svelte';
	import CoachName from '#lib/components/account/CoachName.svelte';
	import { athleteSchema } from '#lib/domain/types.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { store } from '#lib/store/db.svelte.ts';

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
{#if store.remote && store.isCoach}
	<CoachName />
{/if}
<form
	class="panel grid max-w-2xl gap-3 sm:grid-cols-2"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	oninput={() => (saved = false)}
	novalidate
>
	<fieldset class="contents" disabled={store.isCoach}>
		<AthleteFields {athlete} {errors} unit={unit()} />
	</fieldset>
	<TrainingMaxFields
		legend="Training max in {unit()}, used for percentage prescriptions{store.isCoach
			? ''
			: '. Set by your coach'}"
		max={athlete.trainingMax}
		{errors}
		unit={unit()}
		disabled={!store.isCoach}
	/>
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
