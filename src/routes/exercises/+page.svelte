<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Confirm from '$lib/components/Confirm.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Segmented from '$lib/components/Segmented.svelte';
	import VideoButton from '$lib/components/VideoButton.svelte';
	import { deleteVideos } from '$lib/store/videos';
	import { searchExercises } from '$lib/domain/search';
	import { exerciseDefSchema, type ExerciseDef } from '$lib/domain/types';
	import { linkErrors, parseForm } from '$lib/forms';
	import { swapIn } from '$lib/motion';
	import { store, uid } from '$lib/store/db.svelte';
	import { param, setParam } from '$lib/url';

	const CATEGORIES = [
		['all', 'All'],
		['squat', 'Squat'],
		['bench', 'Bench'],
		['deadlift', 'Deadlift'],
		['accessory', 'Accessory']
	] as const;
	const category = $derived(param('category', CATEGORIES, 'all'));
	let query = $state('');
	const results = $derived(
		searchExercises(store.exercises, query).filter(
			(e) => category === 'all' || e.category === category
		)
	);
	// The list is long, so it grows on request. A new search or category starts over.
	const PAGE = 50;
	let limit = $derived((void query, void category, PAGE));
	let instructions = $state.raw<Record<string, string>>({});
	// Loaded here only, so the long text stays out of the main bundle.
	onMount(async () => {
		instructions = (await import('$lib/data/catalog/instructions.json')).default;
	});

	let open = $state(false);
	let editing = $state<ExerciseDef>();
	let removing = $state<ExerciseDef>();
	let confirming = $state(false);
	let errors = $state<Record<string, string>>({});

	const usedIds = $derived(
		new Set(
			[
				...store.db.programs.flatMap((p) =>
					p.blocks.flatMap((b) => b.weeks.flatMap((w) => w.days.flatMap((d) => d.exercises)))
				),
				...store.db.sessions.flatMap((s) => s.exercises),
				...store.db.records
			].map((e) => e.exerciseId)
		)
	);

	function edit(exercise?: ExerciseDef) {
		editing = exercise;
		errors = {};
		open = true;
	}

	function submit(event: SubmitEvent) {
		const result = parseForm(event, exerciseDefSchema, (data) => ({
			...data,
			id: editing?.id ?? uid(),
			custom: true
		}));
		errors = result.errors;
		if (!result.data) return;
		if (editing) Object.assign(editing, result.data);
		else store.db.exercises.push(result.data);
		open = false;
	}

	const TEXT = [
		['name', 'Name'],
		['pattern', 'Movement pattern'],
		['equipment', 'Equipment'],
		['muscles', 'Primary muscle group']
	] as const;
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Exercise library</h1>
	<button type="button" class="btn" onclick={() => edit()}>
		<Plus size={16} />Custom exercise
	</button>
</div>
<div class="flex flex-wrap gap-2">
	<input
		class="input max-w-xs"
		type="search"
		aria-label="Search exercises"
		placeholder="Search name, muscle or equipment"
		bind:value={query}
	/>
	<Segmented
		label="Category"
		value={category}
		options={CATEGORIES}
		onchange={(v) => setParam('category', v)}
	/>
</div>

<section class="panel" {@attach swapIn(category)}>
	<ul class="divide-y divide-line">
		{#each results.slice(0, limit) as exercise (exercise.id)}
			<li class="grid gap-2 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-center">
				<div class="min-w-0">
					<p class="font-medium">
						{exercise.name}{#if exercise.custom}<span
								class="ml-2 text-[0.8125rem] font-normal text-accent"
							>
								Custom
							</span>{/if}
					</p>
					<p class="text-sm text-soft">{exercise.description}</p>
					{#if instructions[exercise.id]}
						<details class="text-sm text-soft">
							<summary class="cursor-pointer py-1 hover:text-ink">How to perform</summary>
							<p class="max-w-[65ch] pt-1">{instructions[exercise.id]}</p>
						</details>
					{/if}
				</div>
				<p class="text-[0.8125rem] text-soft">
					{exercise.pattern}, {exercise.equipment.toLowerCase()}, {exercise.muscles.toLowerCase()}
				</p>
				<div class="flex gap-2">
					{#if exercise.videoUrl}<a
							class="btn"
							href={exercise.videoUrl}
							target="_blank"
							rel="noreferrer"
						>
							Reference video
						</a>{/if}
					{#if exercise.custom}
						<VideoButton
							holder={exercise}
							target={{ kind: 'exercise', exerciseId: exercise.id }}
							label={exercise.name}
							canEdit
						/>
						<button type="button" class="btn" onclick={() => edit(exercise)}> Edit </button>
						<button
							type="button"
							class="btn btn-ghost btn-danger"
							disabled={usedIds.has(exercise.id)}
							title={usedIds.has(exercise.id) ? 'Used in a program, session or record' : undefined}
							onclick={() => ((removing = exercise), (confirming = true))}
						>
							Delete
						</button>
					{/if}
				</div>
			</li>
		{:else}
			<li>
				<Empty title="No exercise matches that search.">
					<button type="button" class="btn" onclick={() => edit()}>Add it as custom</button>
				</Empty>
			</li>
		{/each}
	</ul>
	{#if results.length > limit}
		<button type="button" class="btn mt-3" onclick={() => (limit += PAGE)}>
			Show more, {results.length - limit} left
		</button>
	{/if}
</section>

<Confirm
	bind:open={confirming}
	title="Delete {removing?.name}?"
	body="The custom exercise is removed. This cannot be undone."
	action="Delete exercise"
	danger
	onconfirm={() => {
		const id = removing?.id;
		const video = removing?.video;
		if (video) void deleteVideos(store.workspace.activeId, [video.id]).catch(() => {});
		void store.uploads.discardWhere((t) => t.kind === 'exercise' && t.exerciseId === id);
		store.db.exercises = store.db.exercises.filter((e) => e.id !== id);
	}}
/>

<Modal bind:open title={editing ? 'Edit exercise' : 'Custom exercise'}>
	<form class="grid gap-3 sm:grid-cols-2" onsubmit={submit} {@attach linkErrors(errors)} novalidate>
		{#each TEXT as [key, label] (key)}
			<label class="field">
				{label}<input
					class="input"
					name={key}
					value={editing?.[key] ?? ''}
					aria-invalid={!!errors[key]}
				/><span class="text-error">{errors[key]}</span>
			</label>
		{/each}
		<label class="field">
			Category
			<select class="input" name="category" value={editing?.category ?? 'accessory'}>
				{#each CATEGORIES.slice(1) as [value, label] (value)}<option {value}>
						{label}
					</option>{/each}
			</select>
		</label>
		<label class="field">
			Reference video, optional<input
				class="input"
				name="videoUrl"
				type="url"
				value={editing?.videoUrl ?? ''}
				aria-invalid={!!errors.videoUrl}
			/><span class="text-error">{errors.videoUrl}</span>
		</label>
		<label class="field sm:col-span-2">
			Description<textarea
				class="input"
				name="description"
				rows="2"
				value={editing?.description ?? ''}></textarea>
		</label>
		<button type="submit" class="btn btn-primary sm:col-span-2 sm:justify-self-end">
			Save exercise
		</button>
	</form>
</Modal>
