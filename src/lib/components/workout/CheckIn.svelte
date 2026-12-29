<script lang="ts">
	import { fromUnit, toUnit } from '#lib/domain/units.ts';
	import { shown, unit, weight } from '#lib/utils/units.ts';
	import BicepsFlexed from '@lucide/svelte/icons/biceps-flexed';
	import Brain from '@lucide/svelte/icons/brain';
	import Moon from '@lucide/svelte/icons/moon';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';
	import Scale from '@lucide/svelte/icons/scale';
	import Utensils from '@lucide/svelte/icons/utensils';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import { FEELINGS, type Session } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	/** `ensure` hands back the session to write to, starting it if needed. */
	type Props = { session: Session | undefined; ensure?: () => Session | undefined };
	let { session, ensure }: Props = $props();

	const ROW = {
		physical: ['Physical', BicepsFlexed],
		mental: ['Mental', Brain],
		fuel: ['Fuel', Utensils],
		sleep: ['Sleep', Moon]
	} as const;
	const OPTIONS = [
		['bad', 'Bad'],
		['ok', 'OK'],
		['good', 'Good']
	] as const;
	const WORD = { bad: 'Bad', ok: 'OK', good: 'Good' };

	const readOnly = $derived(store.isCoach);

	function change(write: (target: Session) => void) {
		const target = ensure?.();
		if (target) write(target);
	}
</script>

<div class="grid gap-3">
	<h3>How are you feeling?</h3>
	{#if readOnly && !session}
		<p class="text-soft">Nothing logged yet. Only {store.db.athlete.name} can fill this in.</p>
	{/if}
	<ul class="divide-y divide-line">
		{#each FEELINGS as key (key)}
			{const Icon = $derived(ROW[key][1])}
			<li class="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2">
				<span class="flex items-center gap-2 text-sm font-medium">
					<Icon size={16} class="text-soft" aria-hidden="true" />{ROW[key][0]}
				</span>
				{#if readOnly}
					<span class="text-sm text-soft">
						{session?.feeling?.[key] ? WORD[session.feeling[key]] : '–'}
					</span>
				{:else}
					<Segmented
						label={ROW[key][0]}
						value={session?.feeling?.[key] ?? ''}
						options={OPTIONS}
						onchange={(v) => {
							if (v) change((s) => (s.feeling = { ...s.feeling, [key]: v }));
						}}
					/>
				{/if}
			</li>
		{/each}
		<li class="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2">
			<span class="flex items-center gap-2 text-sm font-medium">
				<Scale size={16} class="text-soft" aria-hidden="true" />Body weight
			</span>
			{#if readOnly}
				<span class="text-sm text-soft">
					{session?.bodyweight ? weight(session.bodyweight) : '–'}
				</span>
			{:else}
				<span class="flex items-center gap-2 text-sm text-soft">
					<span class="w-24">
						<NumberInput
							label="Body weight in {unit()}"
							value={session?.bodyweight ? shown(session.bodyweight) : null}
							min={toUnit(30, unit())}
							max={toUnit(250, unit())}
							oncommit={(v) =>
								change((s) => (s.bodyweight = v === null ? null : fromUnit(v, unit())))}
						/>
					</span>
					{unit()}
				</span>
			{/if}
		</li>
	</ul>
	{#if readOnly}
		<p class="flex items-center gap-2 text-sm font-medium">
			<NotebookPen size={16} class="text-soft" aria-hidden="true" />Notes
		</p>
		<p class="text-sm whitespace-pre-line text-soft">{session?.notes || '–'}</p>
	{:else}
		<label class="grid gap-2 text-sm font-medium">
			<span class="flex items-center gap-2">
				<NotebookPen size={16} class="text-soft" aria-hidden="true" />Notes for your coach
			</span>
			<textarea
				class="input field-sizing-content font-normal"
				rows="3"
				placeholder="How was your training today?"
				value={session?.notes ?? ''}
				onchange={(e) => {
					const notes = e.currentTarget.value;
					change((s) => (s.notes = notes));
				}}></textarea>
		</label>
	{/if}
</div>
