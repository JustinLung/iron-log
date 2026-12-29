<script lang="ts">
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import { goto } from '$app/navigation';
	import Archive from '@lucide/svelte/icons/archive';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import { z } from 'zod';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import { setArchived } from '#lib/domain/training/calc.ts';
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
	const programs = $derived(store.db.programs.filter((p) => p.archived === (view === 'archived')));

	let creating = $state(false);
	let errors = $state<Record<string, string>>({});

	const schema = z.object({
		name: z.string().trim().min(2, 'Name the program'),
		description: z.string(),
		startDate: z.iso.date('Pick a start date'),
		weeks: z.coerce.number().int().min(1, 'At least 1 week').max(24, 'At most 24 weeks')
	});

	function create(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		if (!result.data) return;
		const { name, description, startDate, weeks } = result.data;
		const id = store.createProgram(name, description, startDate, weeks);
		creating = false;
		goto(`/programs/${id}`);
	}
</script>

<BackLink />

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Training programs</h1>
	<div class="flex flex-wrap gap-2">
		<Segmented
			label="Programs shown"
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
				<Plus size={16} />New program
			</button>
		{/if}
	</div>
</div>

<div class="grid gap-4" data-stagger {@attach swapIn(view)}>
	{#each programs as program (program.id)}
		{const weeks = $derived(program.blocks.reduce((n, b) => n + b.weeks.length, 0))}
		<article class="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
			<div class="min-w-0">
				<h2 class="text-lg">
					<a
						href="/programs/{program.id}"
						class="inline-flex min-h-8 items-center hover:text-accent"
					>
						{program.name}
					</a>
				</h2>
				<p class="text-soft">{program.description || 'No description yet.'}</p>
				<p class="text-[0.8125rem] text-soft">
					Starts {formatFullDate(program.startDate)},
					{weeks}
					{weeks === 1 ? 'week' : 'weeks'},
					{program.blocks.length}
					{program.blocks.length === 1 ? 'block' : 'blocks'}
				</p>
			</div>
			<div class="flex flex-wrap gap-2">
				<a href="/programs/{program.id}" class="btn">{store.isCoach ? 'Edit' : 'View'}</a>
				{#if store.isCoach}
					<button
						type="button"
						class="btn"
						onclick={() => goto(`/programs/${store.duplicateProgram(program)}`)}
					>
						<Copy size={16} />Duplicate
					</button>
					<button
						type="button"
						class="btn"
						onclick={() => setArchived(program, !program.archived, today())}
					>
						<Archive size={16} />{program.archived ? 'Restore' : 'Archive'}
					</button>
				{/if}
			</div>
		</article>
	{:else}
		<div class="panel">
			<Empty title={view === 'archived' ? 'Nothing is archived.' : 'No current program.'}>
				{#if view === 'current' && store.isCoach}
					<button type="button" class="btn" onclick={() => (creating = true)}>Create one</button>
				{/if}
			</Empty>
		</div>
	{/each}
</div>

<Modal bind:open={creating} title="New program">
	<form class="grid gap-3" onsubmit={create} {@attach linkErrors(errors)} novalidate>
		<label class="field">
			Name
			<input class="input" name="name" aria-invalid={!!errors.name} />
			<span class="text-error">{errors.name}</span>
		</label>
		<label class="field">
			Description
			<textarea class="input" name="description" rows="2"></textarea>
		</label>
		<div class="grid grid-cols-2 gap-3">
			<label class="field">
				Start date
				<input class="input" type="date" name="startDate" value={today()} />
				<span class="text-error">{errors.startDate}</span>
			</label>
			<label class="field">
				Training weeks
				<input class="input" type="number" name="weeks" value="6" min="1" max="24" />
				<span class="text-error">{errors.weeks}</span>
			</label>
		</div>
		<button type="submit" class="btn btn-primary justify-self-end">Create program</button>
	</form>
</Modal>
