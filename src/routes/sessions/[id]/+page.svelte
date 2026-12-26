<script lang="ts">
	import PlateCalculator from '$lib/components/PlateCalculator.svelte';
	import { fromUnit, toUnit } from '$lib/domain/units';
	import { shown, unit, volume, weight as formatted } from '$lib/units';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import CheckIn from '$lib/components/CheckIn.svelte';
	import Confirm from '$lib/components/Confirm.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import NumberInput from '$lib/components/NumberInput.svelte';
	import RestTimer from '$lib/components/RestTimer.svelte';
	import SessionReadout from '$lib/components/SessionReadout.svelte';
	import VideoButton from '$lib/components/VideoButton.svelte';
	import VelocityInputs from '$lib/components/VelocityInputs.svelte';
	import {
		sessionVolume,
		suggestLoad,
		targetLabel,
		velocityLoss,
		velocityNotes
	} from '$lib/domain/calc';
	import { finishSession, lacksWeight, markDone, weightError } from '$lib/domain/log';
	import { formatClock, formatDate } from '$lib/domain/date';
	import { newsKey, replyKey, replySignature, signature } from '$lib/domain/news';
	import { markSeen } from '$lib/seen.svelte';
	import { primeSound } from '$lib/sound';
	import { keepAwake } from '$lib/wake';
	import { SET_TYPE_LABEL, type LoggedExercise, type LoggedSet } from '$lib/domain/types';
	import { sessionVideoIds } from '$lib/domain/video';
	import { store, uid } from '$lib/store/db.svelte';
	import { deleteVideos } from '$lib/store/videos';

	const session = $derived(store.db.sessions.find((s) => s.id === page.params.id));
	const sets = $derived(session?.exercises.flatMap((e) => e.sets) ?? []);
	const done = $derived(sets.filter((s) => s.status === 'done').length);
	const open = $derived(sets.filter((s) => s.status === 'pending').length);
	const current = $derived(sets.find((s) => s.status === 'pending')?.id);
	const running = $derived(session?.status === 'in_progress');
	const velocity = $derived(store.db.velocityTracking);
	const columns = $derived(
		velocity
			? 'grid-cols-5 md:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))_14rem]'
			: 'grid-cols-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_14rem]'
	);

	// Opening a session is what takes it off the notifications.
	$effect(() => {
		if (!session) return;
		const id = store.workspace.activeId;
		const [key, current] = store.isCoach
			? [newsKey(id, session.id), signature(session, store.db.comments)]
			: [replyKey(id, session.id), replySignature(session, store.db.comments)];
		// Nothing to remember for an athlete whose coach has said nothing.
		if (current !== '0') untrack(() => markSeen(key, current));
	});

	// A phone on the floor should still show the timer between sets.
	$effect(() => {
		if (running && !store.isCoach) return keepAwake();
	});

	let restEnds = $state(0);
	let finishing = $state(false);
	let discarding = $state(false);
	/** The set last ticked without a weight to log. */
	let unweighted = $state('');

	let now = $state(Date.now());
	$effect(() => {
		if (!running) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});
	const elapsed = $derived.by(() => {
		if (!session?.startedAt) return '';
		return formatClock(Math.max(0, Math.floor((now - session.startedAt) / 1000)));
	});

	async function complete(set: LoggedSet, exercise: LoggedExercise, button: HTMLButtonElement) {
		if (set.status === 'done') return void (set.status = 'pending');
		// A rejected entry must be corrected, not silently replaced by the prescription.
		const rejected = button.closest('li')?.querySelector<HTMLElement>('[aria-invalid="true"]');
		if (rejected) return rejected.focus();
		// Within the tap, which iOS requires before it will play the beep later.
		if (running && store.db.settings.restTimerSound) primeSound();
		// An untouched field means "as prescribed".
		if (lacksWeight(set)) {
			unweighted = set.id;
			return button.closest('li')?.querySelector('input')?.focus();
		}
		markDone(set);
		if (!running) return;
		restEnds = exercise.restSec ? Date.now() + exercise.restSec * 1000 : 0;
		await tick();
		const next = document.querySelector<HTMLElement>('[data-current="true"]');
		next?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		next?.querySelector('input')?.focus({ preventScroll: true });
	}

	function addSet(exercise: LoggedExercise) {
		const last = exercise.sets.at(-1);
		exercise.sets.push({
			id: uid(),
			type: last?.type ?? 'working',
			targetReps: last?.targetReps ?? 5,
			targetWeight: last?.targetWeight ?? null,
			targetRpe: last?.targetRpe ?? null,
			targetVelocity: last?.targetVelocity,
			weight: null,
			reps: null,
			rpe: null,
			status: 'pending'
		});
	}

	function finish() {
		if (!session) return;
		finishSession(session, Date.now());
		restEnds = 0;
	}

	async function discard() {
		const id = session?.id;
		const videos = session ? sessionVideoIds(session) : [];
		await goto('/sessions');
		store.db.sessions = store.db.sessions.filter((s) => s.id !== id);
		// A file that cannot be removed now is only left over; the workout is gone either way.
		store.forgetComments(videos);
		await store.uploads.discardWhere((t) => t.kind === 'set' && t.sessionId === id);
		await deleteVideos(store.workspace.activeId, videos).catch(() => {});
	}

	const gap = (set: LoggedSet) =>
		set.rpe !== null && set.targetRpe !== null ? set.rpe - set.targetRpe : 0;
</script>

{#if !session}
	<Empty title="That workout no longer exists.">
		<a href="/sessions" class="btn">All sessions</a>
	</Empty>
{:else}
	<header class="grid gap-3">
		<div>
			<h1 class="text-2xl">{session.name}</h1>
			<p class="text-soft">
				{session.week}, {formatDate(session.date, {
					weekday: 'long',
					day: 'numeric',
					month: 'long'
				})}
			</p>
		</div>
		<dl class="grid grid-cols-2 gap-x-6 gap-y-2 sm:flex">
			<div>
				<dt class="text-[0.8125rem] text-soft">Sets done</dt>
				<dd class="figure">{done} of {sets.length}</dd>
			</div>
			<div>
				<dt class="text-[0.8125rem] text-soft">{running ? 'Elapsed' : 'Duration'}</dt>
				<dd class="figure">{running ? elapsed : `${session.durationMin} min`}</dd>
			</div>
			<div>
				<dt class="text-[0.8125rem] text-soft">Volume</dt>
				<dd class="figure">{volume(sessionVolume(session))}</dd>
			</div>
		</dl>
		<progress
			class="h-1 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-raised [&::-webkit-progress-value]:bg-accent"
			max={sets.length || 1}
			value={done}
			aria-label="Workout progress"
		></progress>
	</header>

	{#if store.isCoach}
		<p class="text-soft">Only {store.db.athlete.name} can change this log.</p>
		<SessionReadout {session} />
	{:else}
		{#each session.exercises as exercise (exercise.id)}
			{const name = $derived(store.exercise(exercise.exerciseId)?.name ?? 'Unknown exercise')}
			{const complete_ = $derived(exercise.sets.every((s) => s.status !== 'pending'))}
			<fieldset class="panel grid min-w-0 gap-3" aria-label={name}>
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="flex items-center gap-2">
						{name}
						{#if complete_}<span class="flex items-center gap-1 text-sm font-medium text-success">
								<Check size={15} />Complete
							</span>{/if}
					</h2>
					<p class="text-[0.8125rem] text-soft">
						Rest {Math.round((exercise.restSec / 60) * 10) / 10} min{exercise.tempo
							? `, tempo ${exercise.tempo}`
							: ''}
					</p>
				</div>
				{#if store.exercise(exercise.exerciseId)?.equipment === 'Barbell'}
					{const next = $derived(exercise.sets.find((s) => s.status === 'pending'))}
					<PlateCalculator {name} target={next?.weight ?? next?.targetWeight ?? null} />
				{/if}
				{#if exercise.coachNotes}<p class="text-sm text-soft">Coach: {exercise.coachNotes}</p>{/if}

				<!-- Visual column names only; each input already carries its own label. -->
				<div
					class={['grid gap-2 px-[calc(0.5rem+1px)] text-[0.8125rem] text-soft', columns]}
					aria-hidden="true"
				>
					<span class="max-md:hidden">Set</span>
					<span>Weight, {unit()}</span>
					<span>Reps</span>
					<span>RPE</span>
					{#if velocity}<span>Best m/s</span><span>Last m/s</span>{/if}
				</div>

				<ol class="grid gap-1">
					{#each exercise.sets as set, i (set.id)}
						<li
							data-current={running && set.id === current}
							class={[
								'grid items-start gap-2 rounded-control border p-2',
								columns,
								{
									'border-accent': running && set.id === current,
									'border-transparent':
										set.status !== 'skipped' && !(running && set.id === current),
									'bg-raised': set.status === 'done',
									'border-dashed border-muted': set.status === 'skipped'
								}
							]}
						>
							<p class="text-sm max-md:col-span-full md:pt-2.5">
								<span class="font-medium">{i + 1}. {SET_TYPE_LABEL[set.type]}</span>
								<span class="text-soft">{targetLabel(set, velocity, unit())}</span>
								{#if set.status === 'pending'}
									{const load = $derived(
										suggestLoad(store.db.sessions, exercise.exerciseId, set, {
											date: session.date,
											rounding: store.db.settings,
											skip: session.id
										})
									)}
									{#if load}<span class="block text-accent">Suggested {formatted(load)}</span>{/if}
								{/if}
								{#if velocity}
									{const loss = $derived(velocityLoss(set))}
									{#if loss !== null}<span class="block">{loss}% velocity loss</span>{/if}
									{#each velocityNotes(set) as note (note)}
										<span class="block text-warning">{note}</span>
									{/each}
								{/if}
								{#if Math.abs(gap(set)) >= 1}
									<span class="block text-warning">
										{Math.abs(gap(set))} RPE {gap(set) > 0 ? 'harder' : 'easier'} than planned
									</span>
								{/if}
							</p>
							<NumberInput
								label="{name} set {i + 1} weight in {unit()}"
								error={weightError(set, unweighted)}
								placeholder={unit()}
								value={set.weight === null ? null : shown(set.weight)}
								min={0}
								max={toUnit(1000, unit())}
								oncommit={(v) => (set.weight = v === null ? null : fromUnit(v, unit()))}
							/>
							<NumberInput
								label="{name} set {i + 1} reps"
								placeholder="reps"
								value={set.reps}
								min={0}
								max={100}
								integer
								oncommit={(v) => (set.reps = v)}
							/>
							<NumberInput
								label="{name} set {i + 1} actual RPE"
								placeholder="RPE"
								value={set.rpe}
								min={5}
								max={10}
								oncommit={(v) => (set.rpe = v)}
							/>
							{#if velocity}
								<VelocityInputs
									{set}
									label="{name} set {i + 1}"
									empty="m/s"
									onedit={(change) => change(set)}
								/>
							{/if}
							<div class="flex justify-end gap-1 max-md:col-span-full">
								<button
									type="button"
									class={[
										'btn',
										{
											'border-transparent bg-transparent hover:border-muted': set.status === 'done'
										}
									]}
									aria-pressed={set.status === 'done'}
									onclick={(e) => complete(set, exercise, e.currentTarget)}
								>
									<Check size={15} class={set.status === 'done' ? 'text-accent' : ''} />Done<span
										class="sr-only"
									>
										, set {i + 1} of {name}
									</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost"
									aria-pressed={set.status === 'skipped'}
									onclick={() => (set.status = set.status === 'skipped' ? 'pending' : 'skipped')}
								>
									{set.status === 'skipped' ? 'Unskip' : 'Skip'}<span class="sr-only">
										, set {i + 1} of {name}
									</span>
								</button>
								<VideoButton
									holder={set}
									target={{ kind: 'set', sessionId: session.id, setId: set.id }}
									comments
									label="set {i + 1} of {name}"
								/>
							</div>
						</li>
					{/each}
				</ol>

				<div class="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
					<button type="button" class="btn" onclick={() => addSet(exercise)}>
						<Plus size={15} />Add set
					</button>
					<input
						class="input"
						aria-label="Notes for {name}"
						placeholder="Notes for this exercise"
						bind:value={exercise.notes}
					/>
				</div>
			</fieldset>
		{/each}

		<section class="panel" aria-label="Check-in">
			<CheckIn {session} ensure={() => session} />
		</section>
	{/if}

	<div class="flex flex-wrap justify-between gap-2">
		{#if !store.isCoach}
			<button type="button" class="btn btn-ghost btn-danger" onclick={() => (discarding = true)}>
				{running ? 'Discard workout' : 'Delete from log'}
			</button>
		{/if}
		{#if running && !store.isCoach}
			<button
				type="button"
				class="btn btn-primary"
				disabled={!done}
				onclick={() => (finishing = true)}
			>
				Finish workout
			</button>
		{:else}
			<a href="/sessions" class="btn">Back to sessions</a>
		{/if}
	</div>

	<RestTimer bind:endsAt={restEnds} sound={store.db.settings.restTimerSound} />

	<Confirm
		bind:open={finishing}
		title="Finish this workout?"
		body={open
			? `${open} unfinished sets will be marked as skipped.`
			: 'Every set is accounted for.'}
		action="Finish workout"
		onconfirm={finish}
	/>
	<Confirm
		bind:open={discarding}
		title="Remove this workout?"
		body="The logged sets and their videos are deleted. This cannot be undone."
		action="Remove workout"
		danger
		onconfirm={discard}
	/>
{/if}
