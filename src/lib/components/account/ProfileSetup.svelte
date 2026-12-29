<script lang="ts">
	import AthleteFields from '#lib/components/athlete/AthleteFields.svelte';
	import { athleteSchema, type Unit } from '#lib/domain/types.ts';
	import { fromUnit } from '#lib/domain/units.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { store } from '#lib/store/db.svelte.ts';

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
	<AthleteFields athlete={{ name: store.account?.name }} {errors} bind:unit chooseUnit />
	<button type="submit" class="btn btn-primary justify-center">Save profile</button>
	<p role="alert" class="text-sm text-error">{failure}</p>
</form>
