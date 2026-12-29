<script lang="ts">
	import WeightClassSelect from '#lib/components/athlete/WeightClassSelect.svelte';
	import { competitionSchema, type Competition } from '#lib/domain/types.ts';
	import { today } from '#lib/domain/date.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { keep, unitMessage } from '#lib/domain/units.ts';
	import { shown, unit } from '#lib/utils/units.ts';
	import { store, uid } from '#lib/store/db.svelte.ts';

	let { competition, onsave }: { competition?: Competition; onsave: (value: Competition) => void } =
		$props();
	let errors = $state<Record<string, string>>({});

	const blank = () => {
		const attempt = () => ({ weight: null, result: 'pending' as const });
		const three = () => [attempt(), attempt(), attempt()] as Competition['attempts']['squat'];
		return { squat: three(), bench: three(), deadlift: three() };
	};

	function submit(event: SubmitEvent) {
		const result = parseForm(event, competitionSchema, (data) => ({
			...data,
			id: competition?.id ?? uid(),
			bodyweight: keep(
				Number(data.bodyweight),
				competition?.bodyweight ?? store.db.athlete.bodyweight,
				unit()
			),
			attempts: competition ? $state.snapshot(competition.attempts) : blank()
		}));
		errors = result.errors;
		if (result.data) onsave(result.data);
	}

	const FIELDS = [
		['name', 'Competition name', 'text'],
		['date', 'Date', 'date'],
		['federation', 'Federation', 'text'],
		['bodyweight', 'Bodyweight', 'number'],
		['location', 'Location', 'text']
	] as const;
	const fallback = $derived({
		date: today(),
		federation: 'IPF',
		weightClass: store.db.athlete.weightClass,
		bodyweight: store.db.athlete.bodyweight,
		name: '',
		location: ''
	});
</script>

<form class="grid gap-3 sm:grid-cols-2" onsubmit={submit} {@attach linkErrors(errors)} novalidate>
	{#each FIELDS as [key, label, type] (key)}
		<label class="field">
			{label}{key === 'bodyweight' ? `, ${unit()}` : ''}
			<input
				class="input"
				name={key}
				{type}
				step="0.05"
				value={key === 'bodyweight'
					? shown(competition?.bodyweight ?? fallback.bodyweight)
					: (competition?.[key] ?? fallback[key])}
				aria-invalid={!!errors[key]}
			/>
			<span class="text-error">{unitMessage(errors[key], unit())}</span>
		</label>
	{/each}
	<label class="field">
		Weight class<WeightClassSelect
			sex={store.db.athlete.sex}
			value={competition?.weightClass ?? fallback.weightClass}
		/><span class="text-error">{errors.weightClass}</span>
	</label>
	<label class="field">
		Status
		<select class="input" name="status" value={competition?.status ?? 'upcoming'}>
			<option value="upcoming">Upcoming</option><option value="completed">Completed</option><option
				value="withdrawn"
			>
				Withdrawn
			</option>
		</select>
	</label>
	<button type="submit" class="btn btn-primary self-end">Save competition</button>
</form>
