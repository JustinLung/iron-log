<!-- One set of a workout: a line when folded away on a phone, otherwise its fields. -->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Video from '@lucide/svelte/icons/video';
	import { tick } from 'svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import VelocityInputs from '#lib/components/workout/VelocityInputs.svelte';
	import {
		suggestLoad,
		targetLabel,
		velocityLoss,
		velocityNotes
	} from '#lib/domain/training/calc.ts';
	import {
		SET_TYPE_LABEL,
		type LoggedExercise,
		type LoggedSet,
		type Session
	} from '#lib/domain/types.ts';
	import { fromUnit, toUnit } from '#lib/domain/units.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { primeSound } from '#lib/utils/sound.ts';
	import { shown, unit, weight as formatted } from '#lib/utils/units.ts';

	type Props = {
		session: Session;
		exercise: LoggedExercise;
		set: LoggedSet;
		/** Its place among the sets shown, from 1. */
		number: number;
		/** The exercise, for the accessible names. */
		name: string;
		/** The grid the fields share with the column names above them. */
		columns: string;
		collapsed: boolean;
		running: boolean;
		/** The next set to do in a workout that is running. */
		current: boolean;
		onshow: () => void;
		/** A field was typed in: what it sets, and the typed value. */
		onentry: (
			patch: Partial<Pick<LoggedSet, 'weight' | 'reps' | 'rpe'>>,
			typed: number | null
		) => void;
		onedit: (change: (set: LoggedSet) => void) => void;
		onuse: (load: number | null) => void;
		onskip: () => void;
		onremove: () => void;
	};
	let {
		session,
		exercise,
		set,
		number,
		name,
		columns,
		collapsed,
		running,
		current,
		onshow,
		onentry,
		onedit,
		onuse,
		onskip,
		onremove
	}: Props = $props();

	let row = $state<HTMLElement>();
	const velocity = $derived(store.db.velocityTracking);
	const load = $derived(
		set.status === 'pending'
			? suggestLoad(store.db.sessions, exercise.exerciseId, set, {
					date: session.date,
					rounding: store.db.settings,
					skip: session.id
				})
			: null
	);
	const usable = $derived(set.weight ?? set.targetWeight ?? load);
	const useReps = $derived(set.type === 'amrap' ? 0 : (set.reps ?? set.targetReps));

	/** What was lifted, for a ticked set shown as one line. */
	const logged = $derived(
		[
			set.weight === null ? '' : formatted(set.weight),
			set.reps === null ? '' : `× ${set.reps}`,
			set.rpe === null ? '' : `@ RPE ${set.rpe}`
		]
			.filter(Boolean)
			.join(' ')
	);
	const gap = $derived(set.rpe !== null && set.targetRpe !== null ? set.rpe - set.targetRpe : 0);

	async function use() {
		onuse(load);
		await tick();
		// The button is gone, so the focus moves to the first field still to fill.
		[...(row?.querySelectorAll('input') ?? [])].find((input) => !input.value)?.focus();
	}

	async function skip() {
		const unskipping = set.status === 'skipped';
		onskip();
		// Unskipping a filled-in set takes the pressed button away, so the focus stays on its row.
		if (!unskipping || (set.status as LoggedSet['status']) !== 'done') return;
		await tick();
		row?.focus();
	}
</script>

{#if collapsed}
	<li>
		<button
			type="button"
			class={[
				'flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-control border px-2 py-1.5 text-left text-[0.8125rem]',
				set.status === 'skipped' ? 'border-dashed border-muted' : 'border-transparent',
				set.status === 'done' && 'bg-raised'
			]}
			aria-expanded="false"
			onclick={onshow}
		>
			<span class="min-w-0">
				<span class="font-medium">{number}. {SET_TYPE_LABEL[set.type]}</span>
				<span class="text-soft">
					{set.status === 'done' ? logged : targetLabel(set, velocity, unit())}
				</span>
			</span>
			<span class="flex shrink-0 items-center gap-2 text-soft">
				{#if set.video}<Video size={16} aria-label="Has a video" />{/if}
				{#if set.status === 'done'}
					<Check size={16} class="text-accent" aria-label="Done" />
				{:else if set.status === 'skipped'}
					Skipped
				{:else}
					<ChevronDown size={16} aria-hidden="true" />
				{/if}
			</span>
		</button>
	</li>
{:else}
	<li
		bind:this={row}
		data-set={set.id}
		onpointerdown={() => running && store.db.settings.restTimerSound && primeSound()}
		data-current={current}
		tabindex="-1"
		class={[
			'grid items-start gap-2 rounded-control border p-2',
			columns,
			{
				'border-accent': current,
				'border-transparent': set.status !== 'skipped' && !current,
				'bg-raised': set.status === 'done',
				'border-dashed border-muted': set.status === 'skipped'
			}
		]}
	>
		<div class="max-md:col-span-full">
			<p class="text-sm md:pt-2.5">
				<span class="font-medium">{number}. {SET_TYPE_LABEL[set.type]}</span>
				<span class="text-soft">{targetLabel(set, velocity, unit())}</span>
				{#if load}<span class="block text-accent">
						Suggested {formatted(load)}
					</span>{/if}
				{#if velocity}
					{const loss = $derived(velocityLoss(set))}
					{#if loss !== null}<span class="block">{loss}% velocity loss</span>{/if}
					{#each velocityNotes(set) as note (note)}
						<span class="block text-warning">{note}</span>
					{/each}
				{/if}
				{#if Math.abs(gap) >= 1}
					<span class="block text-warning">
						{Math.abs(gap)} RPE {gap > 0 ? 'harder' : 'easier'} than planned
					</span>
				{/if}
			</p>
			{#if set.status === 'pending' && usable !== null && (set.weight === null || (set.reps === null && set.type !== 'amrap' && set.targetReps))}
				<button type="button" class="btn mt-1" onclick={use}>
					Use {formatted(usable)}{useReps ? ` × ${useReps}` : ''}<span class="sr-only">
						, set {number} of {name}
					</span>
				</button>
			{/if}
		</div>
		<NumberInput
			label="{name} set {number} weight in {unit()}"
			placeholder={unit()}
			value={set.weight === null ? null : shown(set.weight)}
			min={0}
			max={toUnit(1000, unit())}
			oncommit={(v) => onentry({ weight: v === null ? null : fromUnit(v, unit()) }, v)}
		/>
		<NumberInput
			label="{name} set {number} reps"
			placeholder="reps"
			value={set.reps}
			min={0}
			max={100}
			integer
			oncommit={(v) => onentry({ reps: v }, v)}
		/>
		<NumberInput
			label="{name} set {number} actual RPE"
			placeholder="RPE"
			value={set.rpe}
			min={1}
			max={10}
			oncommit={(v) => onentry({ rpe: v }, v)}
		/>
		{#if velocity}
			<VelocityInputs {set} label="{name} set {number}" empty="m/s" {onedit} />
		{/if}
		<div class="flex items-center justify-end gap-1 max-md:col-span-full">
			<span class="mr-auto flex items-center gap-1 text-sm text-soft md:mr-1" role="status">
				{#if set.status === 'done'}
					<Check size={16} class="text-accent" aria-hidden="true" />Done<span class="sr-only">
						, set {number} of {name}
					</span>
				{/if}
			</span>
			<VideoButton
				holder={set}
				target={{ kind: 'set', sessionId: session.id, setId: set.id }}
				comments
				label="set {number} of {name}"
			/>
			{#if set.extra}
				<button
					type="button"
					class="btn btn-ghost btn-icon btn-danger"
					aria-label="Remove set {number} of {name}"
					onclick={onremove}
				>
					<Trash size={16} />
				</button>
			{/if}
			<!--
				Gone from a done set, where one press would wipe what was lifted. It keeps its
				space, and comes after the video button so that Tab from RPE has a target that stays.
			-->
			<button
				type="button"
				class={['btn', set.status === 'done' && 'invisible']}
				aria-pressed={set.status === 'skipped'}
				onclick={skip}
			>
				{set.status === 'skipped' ? 'Unskip' : 'Skip'}<span class="sr-only">
					, set {number} of {name}
				</span>
			</button>
		</div>
	</li>
{/if}
