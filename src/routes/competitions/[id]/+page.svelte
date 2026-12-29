<script lang="ts">
	import { suggestAttempts, recentE1rm } from '#lib/domain/training/lifting.ts';
	import { today } from '#lib/domain/date.ts';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CompetitionForm from '#lib/components/competition/CompetitionForm.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import { bestAttempt, dots, meetTotal, wilks } from '#lib/domain/training/calc.ts';
	import { LIFTS, LIFT_LABEL, type Attempt, type Lift } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { kgNote, keep, toUnit } from '#lib/domain/units.ts';
	import { shown, unit, weight } from '#lib/utils/units.ts';

	const meet = $derived(store.db.competitions.find((c) => c.id === page.params.id));
	const total = $derived(meet ? meetTotal(meet) : 0);
	const stats = $derived.by(() => {
		if (!meet) return [];
		const { bodyweight } = meet;
		const { sex } = store.db.athlete;
		return [
			...LIFTS.map((l) => {
				const best = bestAttempt(meet, l);
				return [`Best ${LIFT_LABEL[l].toLowerCase()}`, best ? weight(best) : 'None'];
			}),
			['Total', total ? weight(total) : 'None'],
			['DOTS', total ? dots(total, bodyweight, sex) : 'None'],
			['Wilks', total ? wilks(total, bodyweight, sex) : 'None']
		];
	});
	// From the six weeks up to the meet, or up to now while it is further off.
	const suggestions = $derived.by(() => {
		if (!meet || meet.status !== 'upcoming') return {};
		const asOf = meet.date < today() ? meet.date : today();
		return Object.fromEntries(
			LIFTS.map((lift) => [lift, suggestAttempts(recentE1rm(store.db.sessions, lift, asOf))])
		) as Partial<Record<Lift, number[] | null>>;
	});

	/** Fills only what is still empty, so a chosen weight is never replaced. */
	function fill(lift: Lift, weights: number[]) {
		meet?.attempts[lift].forEach((attempt, i) => (attempt.weight ??= weights[i]));
	}

	let removing = $state(false);
	let saved = $state(false);

	async function remove() {
		const id = meet?.id;
		await goto('/competitions');
		store.db.competitions = store.db.competitions.filter((c) => c.id !== id);
	}
</script>

{#if !meet}
	<Empty title="That competition no longer exists.">
		<a href="/competitions" class="btn">All competitions</a>
	</Empty>
{:else}
	<h1 class="text-2xl">{meet.name}</h1>
	<dl class="panel grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
		{#each stats as [label, value] (label)}
			<div>
				<dt class="text-[0.8125rem] text-soft">{label}</dt>
				<dd class="figure">{value}</dd>
			</div>
		{/each}
	</dl>

	{#if store.isCoach}
		<p class="text-soft">Only {store.db.athlete.name} can change this meet.</p>
	{/if}

	{#if Object.values(suggestions).some(Boolean)}
		<p class="text-[0.8125rem] text-soft">
			Suggestions are about 91, 96 and 101% of the best estimated 1RM of the last six weeks. They
			are a starting point, not a plan.
		</p>
	{/if}

	<fieldset class="grid min-w-0 gap-4 lg:grid-cols-3" disabled={store.isCoach} data-stagger>
		{#each LIFTS as lift (lift)}
			<section class="panel grid content-start gap-3" aria-label={LIFT_LABEL[lift]}>
				<h2>{LIFT_LABEL[lift]}</h2>
				{#if suggestions[lift]}
					<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
						<p class="text-soft">
							Suggested {suggestions[lift].map(shown).join(', ')}
							{unit()}{unit() === 'lb' ? ` (${suggestions[lift].join(', ')} kg)` : ''}
						</p>
						{#if !store.isCoach && meet.attempts[lift].some((a) => a.weight === null)}
							<button type="button" class="btn" onclick={() => fill(lift, suggestions[lift]!)}>
								Fill empty<span class="sr-only">&nbsp;{LIFT_LABEL[lift]} attempts</span>
							</button>
						{/if}
					</div>
				{/if}
				{#each meet.attempts[lift] as attempt, i (i)}
					<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
						<div class="field">
							Attempt {i + 1}, {unit()}
							<NumberInput
								label="{LIFT_LABEL[lift]} attempt {i + 1} weight in {unit()}"
								value={attempt.weight === null ? null : shown(attempt.weight)}
								min={0}
								max={toUnit(1000, unit())}
								oncommit={(v) =>
									(attempt.weight = v === null ? null : keep(v, attempt.weight, unit()))}
							/>
							{#if unit() === 'lb' && attempt.weight !== null}
								<span class="text-[0.8125rem] text-soft">{kgNote(attempt.weight)}</span>
							{/if}
						</div>
						<label class="field">
							Result
							<select
								class="input"
								value={attempt.result}
								onchange={(e) => (attempt.result = e.currentTarget.value as Attempt['result'])}
							>
								<option value="pending">Planned</option><option value="good">
									Good lift
								</option><option value="missed">No lift</option>
							</select>
						</label>
					</div>
				{/each}
			</section>
		{/each}
	</fieldset>

	<fieldset class="panel grid min-w-0 gap-3" aria-labelledby="details" disabled={store.isCoach}>
		<h2 id="details">Details</h2>
		<CompetitionForm
			competition={meet}
			onsave={(value) => {
				Object.assign(meet, value);
				saved = true;
			}}
		/>
		<p role="status" class="text-sm text-success">{saved ? 'Competition saved.' : ''}</p>
	</fieldset>

	{#if !store.isCoach}
		<button
			type="button"
			class="btn btn-danger justify-self-start"
			onclick={() => (removing = true)}
		>
			Delete competition
		</button>
	{/if}
	<Confirm
		bind:open={removing}
		title="Delete {meet.name}?"
		body="The attempts and result are removed. This cannot be undone."
		action="Delete competition"
		danger
		onconfirm={remove}
	/>
{/if}
