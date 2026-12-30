<script lang="ts">
	import { goto } from '$app/navigation';
	import Archive from '@lucide/svelte/icons/archive';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import { z } from 'zod';
	import Empty from '#lib/components/ui/Empty.svelte';
	import NextStep from '#lib/components/athlete/NextStep.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import { blockStatus } from '#lib/domain/training/calc.ts';
	import { allBlocks, nextStart } from '#lib/domain/training/program.ts';
	import { formatFullDate, today } from '#lib/domain/date.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { swapIn } from '#lib/utils/motion.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { param, setParam } from '#lib/utils/url.ts';

	const VIEWS = [
		['current', 'Current'],
		['archived', 'Archived']
	] as const;
	const view = $derived(param('view', VIEWS, 'current'));
	// Newest first: the block being trained or planned is what gets opened.
	const blocks = $derived(
		allBlocks(store.db.programs.filter((p) => p.archived === (view === 'archived'))).reverse()
	);
	const STATUS = { planned: 'Planned', active: 'Active', completed: 'Completed' };

	let creating = $state(false);
	let errors = $state<Record<string, string>>({});

	const schema = z.object({
		name: z.string().trim().min(1, 'Name the block'),
		objective: z.string(),
		startDate: z.iso.date('Pick a start date'),
		weeks: z.coerce.number().int().min(1, 'At least 1 week').max(24, 'At most 24 weeks')
	});

	function create(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		if (!result.data) return;
		const { name, objective, startDate, weeks } = result.data;
		const id = store.createBlock(name, objective, startDate, weeks);
		creating = false;
		goto(`/blocks/${id}`);
	}
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Training blocks</h1>
	<div class="flex flex-wrap gap-2">
		<Segmented
			label="Blocks shown"
			value={view}
			options={VIEWS}
			onchange={(v) => setParam('view', v)}
		/>
		{#if store.isCoach}
			<button
				type="button"
				class="btn"
				onclick={() => {
					errors = {};
					creating = true;
				}}
			>
				<Plus size={16} />New block
			</button>
		{/if}
	</div>
</div>

<div class="grid gap-4" data-stagger {@attach swapIn(view)}>
	{#each blocks as { program, block } (block.id)}
		<article class="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
			<div class="min-w-0">
				<h2 class="text-lg">
					<a href="/blocks/{block.id}" class="inline-flex min-h-8 items-center hover:text-accent">
						{block.name}
					</a>
				</h2>
				<p class="text-soft">{block.objective || 'No objective yet.'}</p>
				<p class="text-[0.8125rem] text-soft">
					{STATUS[blockStatus(block, today())]}. Starts {formatFullDate(block.startDate)},
					{block.weeks.length}
					{block.weeks.length === 1 ? 'week' : 'weeks'}
				</p>
			</div>
			<div class="flex flex-wrap gap-2">
				<a href="/blocks/{block.id}" class="btn">{store.isCoach ? 'Edit' : 'View'}</a>
				{#if store.isCoach}
					<button
						type="button"
						class="btn"
						onclick={() => goto(`/blocks/${store.duplicateBlock(block)}`)}
					>
						<Copy size={16} />Duplicate
					</button>
					<button
						type="button"
						class="btn"
						onclick={() => store.archiveBlock(block.id, !program.archived)}
					>
						<Archive size={16} />{program.archived ? 'Restore' : 'Archive'}
					</button>
				{/if}
			</div>
		</article>
	{:else}
		<div class="panel">
			<Empty title={view === 'archived' ? 'Nothing is archived.' : 'No current block.'}>
				{#if view === 'current'}
					{#if store.isCoach}
						<button type="button" class="btn" onclick={() => (creating = true)}>Create one</button>
					{:else}
						<NextStep />
					{/if}
				{/if}
			</Empty>
		</div>
	{/each}
</div>

<Modal bind:open={creating} title="New block">
	<form class="grid gap-3" onsubmit={create} {@attach linkErrors(errors)} novalidate>
		<label class="field">
			Name
			<input class="input" name="name" aria-invalid={!!errors.name} />
			<span class="text-error">{errors.name}</span>
		</label>
		<label class="field">
			Training objective
			<textarea class="input" name="objective" rows="2"></textarea>
		</label>
		<div class="grid grid-cols-2 gap-3">
			<label class="field">
				Start date
				<input
					class="input"
					type="date"
					name="startDate"
					value={nextStart(store.db.programs, today())}
				/>
				<span class="text-error">{errors.startDate}</span>
			</label>
			<label class="field">
				Training weeks
				<input class="input" type="number" name="weeks" value="4" min="1" max="24" />
				<span class="text-error">{errors.weeks}</span>
			</label>
		</div>
		<button type="submit" class="btn btn-primary justify-self-end">Create block</button>
	</form>
</Modal>
