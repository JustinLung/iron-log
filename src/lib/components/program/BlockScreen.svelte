<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import Check from '@lucide/svelte/icons/check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import BlockPicker from '#lib/components/program/BlockPicker.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import DayCard from '#lib/components/program/DayCard.svelte';
	import DayEditor from '#lib/components/program/DayEditor.svelte';
	import DaySheet from '#lib/components/program/DaySheet.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import NextStep from '#lib/components/athlete/NextStep.svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import WeekRail from '#lib/components/program/WeekRail.svelte';
	import { allBlocks, currentBlock } from '#lib/domain/training/program.ts';
	import { addDays, today, weekStart } from '#lib/domain/date.ts';
	import { currentWeek, dayDone, weekProgress } from '#lib/domain/training/log.ts';
	import type { Block, Week } from '#lib/domain/types.ts';
	import { swapIn, unfold } from '#lib/utils/motion.ts';
	import { store, uid } from '#lib/store/db.svelte.ts';
	import { setParam, setParams } from '#lib/utils/url.ts';

	// Without an id: the current block.
	let { id }: { id?: string } = $props();

	// The block picked without an id stays on screen, though editing its dates may leave another one
	// current. Not state: it is only read back when the log changes.
	let held: string | undefined;
	const found = $derived.by(() => {
		if (id) return allBlocks(store.db.programs).find((b) => b.block.id === id);
		const listed = store.db.programs.filter((p) => !p.archived);
		const picked =
			allBlocks(listed).find((b) => b.block.id === held) ?? currentBlock(listed, today());
		held = picked?.block.id;
		return picked;
	});
	const block = $derived(found?.block);
	// The picker steps through the blocks listed alongside this one: current or archived.
	const siblings = $derived(
		allBlocks(store.db.programs.filter((p) => p.archived === found?.program.archived)).map(
			(b) => b.block
		)
	);
	const current = $derived(block ? currentWeek(block, today()) : -1);
	// Without a week in the URL, the active block opens on the week today falls in.
	const weekIndex = $derived.by(() => {
		if (!block) return 0;
		const asked = page.url.searchParams.get('week');
		const index = asked ? Number(asked) - 1 || 0 : current;
		return Math.min(Math.max(index, 0), block.weeks.length - 1);
	});
	const week = $derived(block?.weeks[weekIndex]);
	const fullDay = $derived(week?.days.find((d) => d.id === page.url.searchParams.get('day')));
	const dateOf = (weekday: number) => addDays(block!.startDate, weekIndex * 7 + weekday);
	const remaining = $derived(week?.days.filter((d) => !dayDone(store.db.sessions, d.id)) ?? []);
	const completed = $derived(week?.days.filter((d) => dayDone(store.db.sessions, d.id)) ?? []);
	// One list each for days and weeks, so that finishing one moves it instead of building it anew.
	const ordered = $derived([...remaining, ...completed]);
	const isNow = $derived(weekIndex === current);
	// A phone has no room for a column of weeks beside the days: the weeks fold out instead.
	const wide = new MediaQuery('width >= 64rem');
	const opened = $derived(page.url.searchParams.has('week') || !!fullDay);
	const weeks = $derived(
		(block?.weeks ?? []).map((w, i) => ({ id: w.id, i, ...weekProgress(store.db.sessions, w) }))
	);
	const openWeeks = $derived(weeks.filter((w) => !w.complete));
	const doneWeeks = $derived(weeks.filter((w) => w.complete));
	let deleting = $state(false);
	// Held by id, so that another block does not arrive already in edit mode.
	let editingId = $state<string>();
	const editingBlock = $derived(!!block && editingId === block.id);
	let checkingId = $state<string>();
	const checking = $derived(block?.weeks.flatMap((w) => w.days).find((d) => d.id === checkingId));

	function setWeeks(target: Block, count: number) {
		while (target.weeks.length < count) target.weeks.push({ id: uid(), days: [] });
		target.weeks.length = count;
	}

	function addDay() {
		if (!week) return;
		const taken = new Set(week.days.map((d) => d.weekday));
		const weekday = [0, 1, 3, 5, 2, 4, 6].find((d) => !taken.has(d)) ?? 6;
		const id = uid();
		week.days.push({ id, name: 'New session', weekday, durationMin: 75, exercises: [] });
		week.days.sort((a, b) => a.weekday - b.weekday);
		// A new session opens on its own, ready to be named and filled.
		setParam('day', id);
	}

	function copyPreviousWeek() {
		if (!block || !week || weekIndex === 0) return;
		week.days = block.weeks[weekIndex - 1].days.map((d) => store.cloneDay(d));
	}

	const DIVIDER =
		'flex items-center gap-4 py-2 text-xs text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line';

	const keepText = (input: HTMLInputElement, current: string, set: (v: string) => void) => {
		if (input.value.trim()) set(input.value.trim());
		else input.value = current;
	};
</script>

{#snippet editButton()}
	{#if store.isCoach}
		<button
			type="button"
			class="btn"
			aria-expanded={editingBlock}
			onclick={() => (editingId = editingBlock ? undefined : block?.id)}
		>
			{#if editingBlock}Done{:else}<Pencil size={16} />Edit block{/if}
		</button>
	{/if}
{/snippet}

{#snippet blockDetails(block: Block)}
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
			<label class="field sm:col-span-4">
				Training objective
				<input class="input" bind:value={block.objective} />
			</label>
			<button type="button" class="btn btn-danger self-end" onclick={() => (deleting = true)}>
				Delete block
			</button>
		</section>
	{/if}
{/snippet}

{#snippet dayActions()}
	{#if fullDay}
		<button type="button" class="btn" onclick={() => setParam('day', '')}>
			<ArrowLeft size={16} />All days
		</button>
	{:else if store.isCoach}
		<button type="button" class="btn ml-auto" onclick={addDay} disabled={week!.days.length >= 7}>
			<Plus size={16} />Add training day
		</button>
	{/if}
{/snippet}

{#snippet dayArea(week: Week)}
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
				<DayCard
					{week}
					day={fullDay}
					date={dateOf(fullDay.weekday)}
					full
					oncheckin={() => (checkingId = fullDay.id)}
				/>
			{/if}
		{/key}
	{:else if !week.days.length}
		<div class="panel">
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
	{:else}
		<div
			class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] items-start gap-3 sm:gap-4"
			data-stagger
		>
			{#each ordered as day, i (day.id)}
				{#if i === remaining.length}<h2 class="col-span-full {DIVIDER}">Completed days</h2>{/if}
				<DayCard {week} {day} date={dateOf(day.weekday)} oncheckin={() => (checkingId = day.id)} />
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet weekRow(item: (typeof weeks)[number])}
	{const shown = $derived(opened && item.i === weekIndex)}
	<div class="grid min-w-0 gap-2">
		<h2>
			<button
				type="button"
				class="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-control text-left text-2xl {item.complete
					? 'text-soft'
					: ''}"
				aria-expanded={shown}
				onclick={() => setParams({ week: shown ? '' : String(item.i + 1), day: '' })}
			>
				<ChevronRight
					size={20}
					class="shrink-0 text-soft transition-transform duration-200 {shown ? 'rotate-90' : ''}"
				/>
				<span class="min-w-0 flex-1">Week {item.i + 1}</span>
				<span
					class="flex shrink-0 items-center gap-1 rounded-full border px-3 py-0.5 text-[0.8125rem] {item.complete
						? 'border-success text-success'
						: item.i === current
							? 'border-accent text-accent'
							: 'border-line text-soft'}"
				>
					{#if item.complete}<Check
							size={14}
							aria-label="Completed"
						/>{:else if item.i === current}Now ·{/if}
					{item.done}/{item.total}
				</span>
			</button>
		</h2>
		{#if shown}
			<div class="grid min-w-0 gap-3" {@attach unfold('section, .panel')}>
				<div class="flex flex-wrap gap-2 empty:hidden">{@render dayActions()}</div>
				{@render dayArea(week!)}
			</div>
		{/if}
	</div>
{/snippet}

{#if !block || !week}
	<Empty title={id ? 'That block no longer exists.' : 'No training block yet.'}>
		{#if !id && !store.isCoach}<NextStep />{/if}
		<a href="/blocks/overview" class="btn">Block overview</a>
	</Empty>
{:else if !wide.current}
	<h1 class="sr-only">{block.name}</h1>
	<div class="flex items-stretch gap-2">
		<div class="min-w-0 flex-1"><BlockPicker blocks={siblings} {block} /></div>
		<a
			href="/blocks/overview"
			class="grid w-16 shrink-0 place-content-center justify-items-center gap-0.5 rounded-control border border-line text-xs text-soft hover:bg-raised"
			aria-label="Block overview"
		>
			<LayoutGrid size={18} aria-hidden="true" />Block
		</a>
	</div>
	{#if store.isCoach}<div>{@render editButton()}</div>{/if}
	{@render blockDetails(block)}

	{#each [...openWeeks, ...doneWeeks] as item, i (item.id)}
		{#if i === openWeeks.length}<h2 class={DIVIDER}>Completed weeks</h2>{/if}
		{@render weekRow(item)}
	{/each}
{:else}
	<div class="grid grid-cols-[16rem_minmax(0,1fr)] items-start gap-6" data-stagger>
		<div
			class="sticky top-(--header-h) -my-6 -ml-6 flex h-[calc(100svh-var(--header-h))] min-w-0 flex-col gap-3 border-r border-line p-4"
		>
			<BlockPicker blocks={siblings} {block} />
			<WeekRail {block} {weekIndex} />
			<div class="mt-auto flex flex-wrap gap-2 border-t border-line pt-4">
				<a href="/blocks/overview" class="btn"><LayoutGrid size={16} />Block overview</a>
				{@render editButton()}
			</div>
		</div>

		<div
			class="grid min-w-0 content-start gap-4"
			data-stagger
			{@attach swapIn(`${block.id} ${weekIndex} ${fullDay?.id ?? ''}`)}
		>
			<div class="flex flex-wrap items-center gap-3">
				<h1 class="text-2xl">Week {weekIndex + 1}<span class="sr-only">, {block.name}</span></h1>
				<span
					class="rounded-full border border-line px-3 py-0.5 text-[0.8125rem] {isNow
						? 'text-accent'
						: 'text-soft'}"
				>
					{isNow ? 'Now · ' : ''}{completed.length}/{week.days.length}
				</span>
				{@render dayActions()}
			</div>
			{@render blockDetails(block)}
			{@render dayArea(week)}
		</div>
	</div>
{/if}

{#if checking}<DaySheet day={checking} onclose={() => (checkingId = undefined)} />{/if}

{#if block}
	<Confirm
		bind:open={deleting}
		title="Delete {block.name}?"
		body="Its weeks and prescriptions are removed. Logged workouts are kept."
		action="Delete block"
		danger
		onconfirm={() => {
			store.removeBlock(block.id);
			goto('/blocks');
		}}
	/>
{/if}
