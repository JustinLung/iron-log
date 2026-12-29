<script lang="ts">
	import Calculator from '@lucide/svelte/icons/calculator';
	import Modal from '#lib/components/ui/Modal.svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import { BARS, PLATES, platesPerSide, warmupSets } from '#lib/domain/training/lifting.ts';
	import { toUnit } from '#lib/domain/units.ts';
	import { shown, unit } from '#lib/utils/units.ts';

	/** What goes on the bar, and how to work up to it. `target` is in kg. */
	let { name, target }: { name: string; target: number | null } = $props();

	let open = $state(false);
	let total = $state<number | null>(null);
	let chosen = $state<number>();

	// A bar chosen in the other unit does not carry over.
	const bar = $derived(chosen && BARS[unit()].includes(chosen) ? chosen : BARS[unit()][0]);
	const step = $derived(unit() === 'kg' ? 2.5 : 5);
	const load = $derived(total === null ? null : platesPerSide(total, bar, PLATES[unit()]));
	const warmups = $derived(total === null ? [] : warmupSets(total, bar, step));

	const perSide = (weight: number) => {
		const { plates } = platesPerSide(weight, bar, PLATES[unit()]);
		return plates.length ? plates.join(' + ') : 'empty bar';
	};

	function show() {
		total = target === null ? null : shown(target);
		open = true;
	}
</script>

<button type="button" class="btn justify-self-start" onclick={show}>
	<Calculator size={16} />Plates and warm-up<span class="sr-only">&nbsp;for {name}</span>
</button>

<Modal bind:open title="Plates and warm-up, {name}">
	<div class="grid gap-3">
		<div class="grid grid-cols-2 gap-3">
			<div class="field">
				Weight, {unit()}
				<NumberInput
					label="Weight to load in {unit()}"
					value={total}
					min={0}
					max={toUnit(1000, unit())}
					oncommit={(v) => (total = v)}
				/>
			</div>
			<label class="field">
				Bar
				<select
					class="input"
					value={bar}
					onchange={(e) => (chosen = Number(e.currentTarget.value))}
				>
					{#each BARS[unit()] as size (size)}<option value={size}>{size} {unit()}</option>{/each}
				</select>
			</label>
		</div>
		{#if total === null || !load}
			<p class="text-soft">Enter the weight to see the plates.</p>
		{:else if total < bar}
			<p class="text-soft">That is less than the bar.</p>
		{:else}
			<p>
				<span class="text-soft">Each side:</span>
				<span class="figure">{perSide(total)}</span>
			</p>
			{#if load.loaded !== total}
				<p class="text-sm text-warning">
					These plates make {load.loaded}
					{unit()}, not {total}
					{unit()}.
				</p>
			{/if}
			{#if warmups.length}
				<table class="table">
					<thead><tr><th>Warm-up</th><th>Reps</th><th>Each side</th></tr></thead>
					<tbody>
						{#each warmups as set (set.weight)}
							<tr>
								<td>{set.weight} {unit()}</td>
								<td>{set.reps}</td>
								<td>{perSide(set.weight)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		{/if}
	</div>
</Modal>
