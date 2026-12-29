<script lang="ts">
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import Chart from '#lib/components/charts/Chart.svelte';
	import CompetitionForm from '#lib/components/competition/CompetitionForm.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import { dots, meetTotal, wilks } from '#lib/domain/training/calc.ts';
	import { formatDate } from '#lib/domain/date.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { shown, unit, weight } from '#lib/utils/units.ts';

	let creating = $state(false);
	const list = $derived([...store.db.competitions].sort((a, b) => b.date.localeCompare(a.date)));
	const totals = $derived(list.filter((c) => meetTotal(c) > 0).reverse());
	const long = { day: 'numeric', month: 'short', year: 'numeric' } as const;
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Competition history</h1>
	{#if !store.isCoach}
		<button type="button" class="btn" onclick={() => (creating = true)}>
			<Plus size={16} />Add competition
		</button>
	{/if}
</div>

<section class="panel grid gap-3" aria-labelledby="totals">
	<h2 id="totals">Total progression</h2>
	<Chart
		label="Competition total by meet"
		unit={unit()}
		labels={totals.map((c) => formatDate(c.date, long))}
		series={[{ name: 'Total', tone: 'accent', data: totals.map((c) => shown(meetTotal(c))) }]}
	/>
</section>

<section class="panel overflow-x-auto">
	{#if list.length}
		<table class="table min-w-[40rem]">
			<thead>
				<tr>
					<th>Competition</th><th>Date</th><th>Status</th><th>Total</th><th>DOTS</th><th>Wilks</th>
				</tr>
			</thead>
			<tbody>
				{#each list as meet (meet.id)}
					{const total = $derived(meetTotal(meet))}
					<tr>
						<td>
							<a
								class="inline-flex min-h-8 items-center font-medium hover:text-accent"
								href="/competitions/{meet.id}"
							>
								{meet.name}
							</a><span class="block text-[0.8125rem] text-soft">
								{meet.federation}, {meet.location}
							</span>
						</td>
						<td class="text-soft">{formatDate(meet.date, long)}</td>
						<td class="text-soft capitalize">{meet.status}</td>
						<td>{total ? weight(total) : 'None yet'}</td>
						<td>{total ? dots(total, meet.bodyweight, store.db.athlete.sex) : ''}</td>
						<td>{total ? wilks(total, meet.bodyweight, store.db.athlete.sex) : ''}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<Empty title="No meets yet." />
	{/if}
</section>

<Modal bind:open={creating} title="Add competition">
	<CompetitionForm
		onsave={(meet) => {
			store.db.competitions.push(meet);
			creating = false;
			goto(`/competitions/${meet.id}`);
		}}
	/>
</Modal>
