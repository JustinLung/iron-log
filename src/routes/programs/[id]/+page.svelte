<script lang="ts">
	import { page } from '$app/state';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import BlockPicker from '$lib/components/BlockPicker.svelte';
	import Confirm from '$lib/components/Confirm.svelte';
	import DayCard from '$lib/components/DayCard.svelte';
	import DayEditor from '$lib/components/DayEditor.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import NumberInput from '$lib/components/NumberInput.svelte';
	import WeekRail from '$lib/components/WeekRail.svelte';
	import { addDays, weekStart } from '$lib/domain/date';
	import { currentWeek, dayDone } from '$lib/domain/log';
	import type { Block } from '$lib/domain/types';
	import { swapIn } from '$lib/motion';
	import { store, uid } from '$lib/store/db.svelte';
	import { setParam, setParams } from '$lib/url';

	const program = $derived(store.db.programs.find((p) => p.id === page.params.id));
	// Without a block in the URL, the program opens on the one that starts last.
	const block = $derived(
		program?.blocks.find((b) => b.id === page.url.searchParams.get('block')) ??
			program?.blocks.toSorted((a, b) => a.startDate.localeCompare(b.startDate)).at(-1)
	);
	// Without a week in the URL, the active block opens on the week still being trained.
	const weekIndex = $derived.by(() => {
		if (!block) return 0;
		const asked = page.url.searchParams.get('week');
		const index = asked
			? Number(asked) - 1 || 0
			: block.status === 'active'
				? currentWeek(block.weeks, store.db.sessions)
				: 0;
		return Math.min(Math.max(index, 0), block.weeks.length - 1);
	});
	const week = $derived(block?.weeks[weekIndex]);
	const fullDay = $derived(week?.days.find((d) => d.id === page.url.searchParams.get('day')));
	const dateOf = (weekday: number) => addDays(block!.startDate, weekIndex * 7 + weekday);
	const trained = $derived(week?.days.filter((d) => dayDone(store.db.sessions, d.id)).length ?? 0);
	let deleting = $state(false);
	let editingProgram = $state(false);
	let editingBlock = $state(false);

	function addBlock() {
		if (!program) return;
		const last = program.blocks.at(-1);
		const start = last ? addDays(last.startDate, last.weeks.length * 7) : program.startDate;
		const next = store.newBlock(`Block ${program.blocks.length + 1}`, start, 4);
		program.blocks.push(next);
		setParams({ block: next.id, week: '', day: '' });
		editingBlock = true;
	}

	function setWeeks(target: Block, count: number) {
		while (target.weeks.length < count) target.weeks.push({ id: uid(), days: [] });
		target.weeks.length = count;
	}

	function addDay() {
		if (!week) return;
		const taken = new Set(week.days.map((d) => d.weekday));
		const weekday = [0, 1, 3, 5, 2, 4, 6].find((d) => !taken.has(d)) ?? 6;
		week.days.push({ id: uid(), name: 'New session', weekday, durationMin: 75, exercises: [] });
		week.days.sort((a, b) => a.weekday - b.weekday);
		// A new session opens on its own, ready to be named and filled.
		setParam('day', week.days.find((d) => d.name === 'New session' && !d.exercises.length)!.id);
	}

	function copyPreviousWeek() {
		if (!block || !week || weekIndex === 0) return;
		week.days = block.weeks[weekIndex - 1].days.map((d) => store.cloneDay(d));
	}

	const keepText = (input: HTMLInputElement, current: string, set: (v: string) => void) => {
		if (input.value.trim()) set(input.value.trim());
		else input.value = current;
	};
</script>

{#if !program}
	<Empty title="That program no longer exists.">
		<a href="/programs" class="btn">All programs</a>
	</Empty>
{:else}
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<h1 class="text-2xl">{program.name}</h1>
			{#if program.description}<p class="text-soft">{program.description}</p>{/if}
		</div>
		{#if store.isCoach}
			<button
				type="button"
				class="btn btn-ghost"
				aria-expanded={editingProgram}
				onclick={() => (editingProgram = !editingProgram)}
			>
				{#if editingProgram}Done{:else}<Pencil size={15} />Edit program{/if}
			</button>
		{/if}
	</header>

	{#if editingProgram}
		<section
			class="panel grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
			aria-label="Program details"
		>
			<label class="field">
				Program name
				<input
					class="input"
					value={program.name}
					onchange={(e) => keepText(e.currentTarget, program.name, (v) => (program.name = v))}
				/>
			</label>
			<label class="field">
				Start date
				<input
					class="input"
					type="date"
					value={program.startDate}
					onchange={(e) =>
						keepText(e.currentTarget, program.startDate, (v) => (program.startDate = v))}
				/>
			</label>
			<label class="field sm:col-span-2">
				Description
				<textarea class="input" rows="2" bind:value={program.description}></textarea>
			</label>
		</section>
	{/if}

	{#if block && week}
		<div class="flex flex-wrap items-center gap-2">
			<BlockPicker blocks={program.blocks} {block} />
			{#if store.isCoach}
				<button
					type="button"
					class="btn btn-ghost"
					aria-expanded={editingBlock}
					onclick={() => (editingBlock = !editingBlock)}
				>
					{#if editingBlock}Done{:else}<Pencil size={15} />Edit block{/if}
				</button>
				<button type="button" class="btn btn-ghost" onclick={addBlock}>
					<Plus size={15} />Add block
				</button>
			{/if}
		</div>
		{#if block.objective && !editingBlock}<p class="text-soft">{block.objective}</p>{/if}

		{#if editingBlock}
			<section class="panel grid gap-3 sm:grid-cols-4" aria-label="Block details">
				<label class="field">
					Block name
					<input
						class="input"
						value={block.name}
						onchange={(e) => keepText(e.currentTarget, block.name, (v) => (block.name = v))}
					/>
				</label>
				<label class="field">
					Block starts
					<input
						class="input"
						type="date"
						value={block.startDate}
						onchange={(e) =>
							keepText(e.currentTarget, block.startDate, (v) => (block.startDate = weekStart(v)))}
					/>
				</label>
				<div class="field">
					Weeks
					<NumberInput
						label="Weeks in block"
						value={block.weeks.length}
						min={Math.max(1, block.weeks.findLastIndex((w) => w.days.length) + 1)}
						max={24}
						integer
						required
						oncommit={(v) => setWeeks(block, v!)}
					/>
				</div>
				<label class="field">
					Status
					<select class="input" bind:value={block.status}>
						<option value="planned">Planned</option>
						<option value="active">Active</option>
						<option value="completed">Completed</option>
					</select>
				</label>
				<label class="field sm:col-span-3">
					Training objective
					<input class="input" bind:value={block.objective} />
				</label>
				<button
					type="button"
					class="btn btn-ghost btn-danger self-end"
					disabled={program.blocks.length === 1}
					onclick={() => (deleting = true)}
				>
					Delete block
				</button>
			</section>
		{/if}

		<div class="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)]">
			<WeekRail {block} {weekIndex} />
			<div
				class="grid min-w-0 content-start gap-3"
				{@attach swapIn(`${block.id} ${weekIndex} ${fullDay?.id ?? ''}`)}
			>
				<div class="flex flex-wrap items-center gap-3">
					{#if fullDay}
						<button type="button" class="btn" onclick={() => setParam('day', '')}>
							<ArrowLeft size={15} />All days
						</button>
					{/if}
					<h2 class="text-xl">Week {weekIndex + 1}</h2>
					<span
						class="rounded-full border px-3 py-0.5 text-[0.8125rem] {week.days.length &&
						trained === week.days.length
							? 'border-accent bg-accent font-semibold text-paper'
							: 'border-line text-soft'}"
					>
						{trained}/{week.days.length} days done
					</span>
					{#if store.isCoach && !fullDay}
						<button
							type="button"
							class="btn ml-auto"
							onclick={addDay}
							disabled={week.days.length >= 7}
						>
							<Plus size={15} />Add training day
						</button>
					{/if}
				</div>

				{#if fullDay}
					{#key fullDay.id}
						{#if store.isCoach}
							<DayEditor
								{week}
								day={fullDay}
								date={dateOf(fullDay.weekday)}
								index={week.days.indexOf(fullDay)}
							/>
						{:else}
							<DayCard {week} day={fullDay} date={dateOf(fullDay.weekday)} full />
						{/if}
					{/key}
				{:else}
					<div
						class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] items-start gap-3"
					>
						{#each week.days as day (day.id)}
							<DayCard {week} {day} date={dateOf(day.weekday)} />
						{:else}
							<div class="panel col-span-full">
								<Empty title="This week has no training days.">
									{#if store.isCoach}
										<div class="flex gap-2">
											<button type="button" class="btn" onclick={addDay}>Add a day</button>
											{#if weekIndex > 0}
												<button type="button" class="btn" onclick={copyPreviousWeek}>
													Copy week {weekIndex}
												</button>
											{/if}
										</div>
									{/if}
								</Empty>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<Confirm
			bind:open={deleting}
			title="Delete {block.name}?"
			body="Its weeks and prescriptions are removed. Logged workouts are kept."
			action="Delete block"
			danger
			onconfirm={() => program.blocks.splice(program.blocks.indexOf(block), 1)}
		/>
	{/if}
{/if}
