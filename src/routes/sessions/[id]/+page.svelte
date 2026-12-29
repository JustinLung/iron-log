<script lang="ts">
	import PlateCalculator from '#lib/components/workout/PlateCalculator.svelte';
	import { fromUnit, toUnit } from '#lib/domain/units.ts';
	import { shown, unit, volume, weight as formatted } from '#lib/utils/units.ts';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Video from '@lucide/svelte/icons/video';
	import Check from '@lucide/svelte/icons/check';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Plus from '@lucide/svelte/icons/plus';
	import CheckIn from '#lib/components/workout/CheckIn.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import RestTimer from '#lib/components/workout/RestTimer.svelte';
	import SessionReadout from '#lib/components/workout/SessionReadout.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import VelocityInputs from '#lib/components/workout/VelocityInputs.svelte';
	import {
		sessionVolume,
		suggestLoad,
		targetLabel,
		velocityLoss,
		velocityNotes
	} from '#lib/domain/training/calc.ts';
	import {
		addExercise,
		byAthlete,
		countedSets,
		fillPlanned,
		finishSession,
		hasEntry,
		originalOf,
		removeExercise,
		replacementOf,
		settle,
		swapExercise,
		swappedOut
	} from '#lib/domain/training/log.ts';
	import ExercisePicker from '#lib/components/program/ExercisePicker.svelte';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import { formatClock, formatDate } from '#lib/domain/date.ts';
	import { newsKey, replyKey, replySignature, signature } from '#lib/domain/coaching/news.ts';
	import { markSeen } from '#lib/state/seen.svelte.ts';
	import { readRest, writeRest } from '#lib/state/rest.ts';
	import { primeSound } from '#lib/utils/sound.ts';
	import { keepAwake } from '#lib/utils/wake.ts';
	import { SET_TYPE_LABEL, type LoggedExercise, type LoggedSet } from '#lib/domain/types.ts';
	import { sessionVideoIds, setVideoIds } from '#lib/domain/video/video.ts';
	import { store, uid } from '#lib/store/db.svelte.ts';

	const session = $derived(store.db.sessions.find((s) => s.id === page.params.id));
	const sets = $derived(session?.exercises.flatMap(countedSets) ?? []);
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

	// On a phone only the next set to do is open, with the one just finished or the one tapped.
	const phone = new MediaQuery('width < 40rem');
	let picked = $state('');
	/** Stays open after it is done, for its video and velocity, until the next one is. */
	let finished = $state('');
	const focus = $derived(phone.current && sets.some((s) => s.id === picked) ? picked : current);
	const isOpen = (id: string) => id === focus || id === finished;

	async function show(id: string | undefined) {
		if (!id) return;
		picked = id;
		finished = '';
		await tick();
		// The tapped button is gone, so the focus moves to what replaced it, without a keyboard.
		const row = document.querySelector<HTMLElement>(`[data-set="${id}"]`);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'nearest' });
	}

	/** Stays with this exercise while it has sets left, even when it was done out of order. */
	function moveOn(exercise: LoggedExercise) {
		picked = exercise.sets.find((s) => s.status === 'pending')?.id ?? '';
	}

	function skip(set: LoggedSet, exercise: LoggedExercise) {
		if (set.status === 'skipped') {
			set.status = 'pending';
			// Filled in before it was skipped, so it is done again.
			settle(set, set.rpe);
			// That takes the pressed button away, so the focus stays on its row.
			// The cast: the compiler does not see that settle changes the status.
			if ((set.status as LoggedSet['status']) === 'done') {
				document.querySelector<HTMLElement>(`[data-set="${set.id}"]`)?.focus();
			}
			return;
		}
		set.status = 'skipped';
		finished = '';
		moveOn(exercise);
	}

	// Opening a session is what takes it off the notifications.
	$effect(() => {
		if (!session) return;
		const id = store.workspace.activeId;
		const [key, current] = store.isCoach
			? [newsKey(id, session.id), signature(session, store.db.comments)]
			: [replyKey(id, session.id), replySignature(session, store.db.comments)];
		// Nothing to remember for an athlete whose coach has said nothing.
		if (current !== '0') untrack(() => markSeen({ [key]: current }));
	});

	// A phone on the floor should still show the timer between sets.
	$effect(() => {
		if (running && !store.isCoach) return keepAwake();
	});

	// Kept on the device, so that leaving the page or reloading does not lose the rest.
	let restEnds = $state(0);
	let restFor = $state('');
	$effect(() => {
		const id = page.params.id ?? '';
		restEnds = readRest(id);
		restFor = id;
	});
	$effect(() => {
		if (restFor) writeRest(restFor, restEnds);
	});
	let finishing = $state(false);
	let discarding = $state(false);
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

	/** Called for every field typed: the last one of the three finishes the set and starts the rest. */
	async function entered(set: LoggedSet, exercise: LoggedExercise, value: number | null) {
		const before = set.status;
		settle(set, value);
		if (set.status === before) return;
		if (set.status !== 'done') return void (picked = set.id);
		finished = set.id;
		moveOn(exercise);
		if (!running) return;
		restEnds = exercise.restSec ? Date.now() + exercise.restSec * 1000 : 0;
		// Lifts the next set clear of the timer, unless the athlete has already gone to another field.
		await new Promise((resolve) => setTimeout(resolve, 100));
		if (document.activeElement instanceof HTMLInputElement) return;
		document.querySelector('[data-current="true"]')?.scrollIntoView({
			block: 'center',
			behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
		});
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
			status: 'pending',
			extra: true
		});
	}

	async function useTarget(set: LoggedSet, exercise: LoggedExercise, load: number | null) {
		fillPlanned(set, load);
		entered(set, exercise, set.reps);
		await tick();
		// The button is gone, so the focus moves to the first field still to fill.
		document
			.querySelectorAll<HTMLInputElement>(`[data-set="${set.id}"] input`)
			.values()
			.find((input) => !input.value)
			?.focus();
	}

	let removing = $state<{ set: LoggedSet; exercise: LoggedExercise }>();
	let confirmingRemove = $state(false);

	/** An untouched set goes at once; one with anything in it asks first. */
	function askRemove(set: LoggedSet, exercise: LoggedExercise) {
		removing = { set, exercise };
		if (hasContent(set)) confirmingRemove = true;
		else void removeSet();
	}

	async function removeSet() {
		if (!removing) return;
		const { set, exercise } = removing;
		exercise.sets = exercise.sets.filter((s) => s.id !== set.id);
		// An added exercise with no sets left is gone.
		if (
			session &&
			byAthlete(exercise) &&
			!exercise.sets.length &&
			!replacementOf(session, exercise)
		) {
			removeExercise(session, exercise);
		}
		await tick();
		document.getElementById(`add-${exercise.id}`)?.focus();
		await discardFiles([set]);
	}

	/** Clears away the videos, uploads and comments of sets that are gone. */
	async function discardFiles(gone: LoggedSet[]) {
		const ids = new Set(gone.map((s) => s.id));
		const videos = setVideoIds(gone);
		store.forgetComments(videos);
		await store.uploads.discardWhere((t) => t.kind === 'set' && ids.has(t.setId));
		await store.removeVideos(store.workspace.activeId, videos);
	}

	/** Opens the first set of an exercise that was just added or swapped in. */
	async function goTo(exerciseId: string) {
		const next = session?.exercises
			.find((e) => e.id === exerciseId)
			?.sets.find((s) => s.status === 'pending');
		await show(next?.id);
	}

	const isFilming = (set: LoggedSet) =>
		store.uploads.list.some((u) => u.target.kind === 'set' && u.target.setId === set.id);
	const hasContent = (set: LoggedSet) => hasEntry(set) || isFilming(set);
	/** A swapped-out set with something in it stays, so that what was entered is not hidden. */
	const visible = (set: LoggedSet) => !swappedOut(set) || hasContent(set);

	let dropping = $state<LoggedExercise>();
	let confirmingDrop = $state(false);

	function askDrop(exercise: LoggedExercise) {
		dropping = exercise;
		if (exercise.notes || exercise.sets.some(hasContent)) confirmingDrop = true;
		else void drop();
	}

	async function drop() {
		if (!session || !dropping) return;
		const gone = dropping.sets;
		removeExercise(session, dropping);
		picked = '';
		finished = '';
		await tick();
		document.getElementById('add-exercise')?.querySelector('button')?.focus();
		await discardFiles(gone);
	}

	function finish() {
		if (!session) return;
		finishSession(session, Date.now());
		restEnds = 0;
	}

	async function discard() {
		const id = session?.id;
		const videos = session ? sessionVideoIds(session) : [];
		restEnds = 0;
		await goto('/sessions');
		store.db.sessions = store.db.sessions.filter((s) => s.id !== id);
		// A file that cannot be removed now is only left over; the workout is gone either way.
		store.forgetComments(videos);
		await store.uploads.discardWhere((t) => t.kind === 'set' && t.sessionId === id);
		await store.removeVideos(store.workspace.activeId, videos);
	}

	/** What was lifted, for a ticked set shown as one line. */
	const logged = (set: LoggedSet) =>
		[
			set.weight === null ? '' : formatted(set.weight),
			set.reps === null ? '' : `× ${set.reps}`,
			set.rpe === null ? '' : `@ RPE ${set.rpe}`
		]
			.filter(Boolean)
			.join(' ');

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
		<dl class="grid grid-cols-3 gap-x-4 gap-y-2 sm:flex sm:gap-x-6">
			<div>
				<dt class="text-[0.8125rem] text-soft">Sets done</dt>
				<dd class="figure max-sm:text-xl">{done} of {sets.length}</dd>
			</div>
			<div>
				<dt class="text-[0.8125rem] text-soft">{running ? 'Elapsed' : 'Duration'}</dt>
				<dd class="figure max-sm:text-xl">{running ? elapsed : `${session.durationMin} min`}</dd>
			</div>
			<div>
				<dt class="text-[0.8125rem] text-soft">Volume</dt>
				<dd class="figure max-sm:text-xl">{volume(sessionVolume(session))}</dd>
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
			{const name = $derived(store.exerciseName(exercise.exerciseId))}
			{const shownSets = $derived(exercise.sets.filter(visible))}
			{const counted = $derived(countedSets(exercise))}
			{const complete_ = $derived(
				counted.length > 0 && counted.every((s) => s.status !== 'pending')
			)}
			{const replacement = $derived(replacementOf(session, exercise))}
			{const original = $derived(originalOf(session, exercise))}
			{const departures = $derived(
				[
					original
						? `Swapped in for ${store.exerciseName(original.exerciseId)}`
						: exercise.added && 'Added during this workout',
					replacement && `Swapped for ${store.exerciseName(replacement.exerciseId)}`
				]
					.filter(Boolean)
					.join('. ')
			)}
			{#if !shownSets.length && replacement}
				<p class="panel border border-line p-3 text-sm text-soft">
					{name}: swapped for {store.exerciseName(replacement.exerciseId)}
				</p>
			{:else if phone.current && !shownSets.some((s) => isOpen(s.id))}
				<button
					type="button"
					class="panel flex min-h-14 cursor-pointer items-center justify-between gap-3 border border-line p-3 text-left"
					aria-expanded="false"
					onclick={() => show((shownSets.find((s) => s.status === 'pending') ?? shownSets[0])?.id)}
				>
					<span class="min-w-0 text-sm font-medium">{name}</span>
					<span class="flex shrink-0 items-center gap-2 text-[0.8125rem] text-soft">
						{#if complete_}<Check size={16} class="text-success" />{/if}
						{counted.filter((s) => s.status === 'done').length} of {counted.length}
						<ChevronDown size={16} aria-hidden="true" />
					</span>
				</button>
			{:else}
				<fieldset class="panel grid min-w-0 gap-3 max-sm:p-3" aria-label={name}>
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<h2 class="flex items-center gap-2">
							{name}
							{#if complete_}<span class="flex items-center gap-1 text-sm font-medium text-success">
									<Check size={16} />Complete
								</span>{/if}
						</h2>
						<p class="text-[0.8125rem] text-soft">
							Rest {Math.round((exercise.restSec / 60) * 10) / 10} min{exercise.tempo
								? `, tempo ${exercise.tempo}`
								: ''}
						</p>
					</div>
					{#if departures}<p class="text-sm text-soft">{departures}</p>{/if}
					{#if store.exercise(exercise.exerciseId)?.equipment === 'Barbell'}
						{const next = $derived(exercise.sets.find((s) => s.status === 'pending'))}
						<PlateCalculator {name} target={next?.weight ?? next?.targetWeight ?? null} />
					{/if}
					{#if exercise.coachNotes}<p class="text-sm text-soft">
							Coach: {exercise.coachNotes}
						</p>{/if}

					<p class="text-[0.8125rem] text-soft">
						A set counts once weight, reps and RPE are filled in. Enter 0 {unit()} for bodyweight.
					</p>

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
						{#each shownSets as set, i (set.id)}
							{#if phone.current && !isOpen(set.id)}
								<li>
									<button
										type="button"
										class={[
											'flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-control border px-2 py-1.5 text-left text-[0.8125rem]',
											set.status === 'skipped'
												? 'border-dashed border-muted'
												: 'border-transparent',
											set.status === 'done' && 'bg-raised'
										]}
										aria-expanded="false"
										onclick={() => show(set.id)}
									>
										<span class="min-w-0">
											<span class="font-medium">{i + 1}. {SET_TYPE_LABEL[set.type]}</span>
											<span class="text-soft">
												{set.status === 'done' ? logged(set) : targetLabel(set, velocity, unit())}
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
									data-set={set.id}
									onpointerdown={() => running && store.db.settings.restTimerSound && primeSound()}
									data-current={running && set.id === focus}
									tabindex="-1"
									class={[
										'grid items-start gap-2 rounded-control border p-2',
										columns,
										{
											'border-accent': running && set.id === focus,
											'border-transparent':
												set.status !== 'skipped' && !(running && set.id === focus),
											'bg-raised': set.status === 'done',
											'border-dashed border-muted': set.status === 'skipped'
										}
									]}
								>
									{const load = $derived(
										set.status === 'pending'
											? suggestLoad(store.db.sessions, exercise.exerciseId, set, {
													date: session.date,
													rounding: store.db.settings,
													skip: session.id
												})
											: null
									)}
									{const usable = $derived(set.weight ?? set.targetWeight ?? load)}
									{const useReps = $derived(
										set.type === 'amrap' ? 0 : (set.reps ?? set.targetReps)
									)}
									<div class="max-md:col-span-full">
										<p class="text-sm md:pt-2.5">
											<span class="font-medium">{i + 1}. {SET_TYPE_LABEL[set.type]}</span>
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
											{#if Math.abs(gap(set)) >= 1}
												<span class="block text-warning">
													{Math.abs(gap(set))} RPE {gap(set) > 0 ? 'harder' : 'easier'} than planned
												</span>
											{/if}
										</p>
										{#if set.status === 'pending' && usable !== null && (set.weight === null || (set.reps === null && set.type !== 'amrap' && set.targetReps))}
											<button
												type="button"
												class="btn mt-1"
												onclick={() => useTarget(set, exercise, load)}
											>
												Use {formatted(usable)}{useReps ? ` × ${useReps}` : ''}<span
													class="sr-only"
												>
													, set {i + 1} of {name}
												</span>
											</button>
										{/if}
									</div>
									<NumberInput
										label="{name} set {i + 1} weight in {unit()}"
										placeholder={unit()}
										value={set.weight === null ? null : shown(set.weight)}
										min={0}
										max={toUnit(1000, unit())}
										oncommit={(v) => {
											set.weight = v === null ? null : fromUnit(v, unit());
											entered(set, exercise, v);
										}}
									/>
									<NumberInput
										label="{name} set {i + 1} reps"
										placeholder="reps"
										value={set.reps}
										min={0}
										max={100}
										integer
										oncommit={(v) => ((set.reps = v), entered(set, exercise, v))}
									/>
									<NumberInput
										label="{name} set {i + 1} actual RPE"
										placeholder="RPE"
										value={set.rpe}
										min={1}
										max={10}
										oncommit={(v) => ((set.rpe = v), entered(set, exercise, v))}
									/>
									{#if velocity}
										<VelocityInputs
											{set}
											label="{name} set {i + 1}"
											empty="m/s"
											onedit={(change) => change(set)}
										/>
									{/if}
									<div class="flex items-center justify-end gap-1 max-md:col-span-full">
										<span
											class="mr-auto flex items-center gap-1 text-sm text-soft md:mr-1"
											role="status"
										>
											{#if set.status === 'done'}
												<Check size={16} class="text-accent" aria-hidden="true" />Done<span
													class="sr-only"
												>
													, set {i + 1} of {name}
												</span>
											{/if}
										</span>
										<VideoButton
											holder={set}
											target={{ kind: 'set', sessionId: session.id, setId: set.id }}
											comments
											label="set {i + 1} of {name}"
										/>
										{#if set.extra}
											<button
												type="button"
												class="btn btn-ghost btn-icon btn-danger"
												aria-label="Remove set {i + 1} of {name}"
												onclick={() => askRemove(set, exercise)}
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
											onclick={() => skip(set, exercise)}
										>
											{set.status === 'skipped' ? 'Unskip' : 'Skip'}<span class="sr-only">
												, set {i + 1} of {name}
											</span>
										</button>
									</div>
								</li>
							{/if}
						{/each}
					</ol>

					<div class="flex flex-wrap gap-2">
						{#if exercise.sets.some((s) => s.status === 'pending')}
							<ExercisePicker
								label="Swap {name} for another exercise"
								text="Swap exercise"
								icon={ArrowLeftRight}
								onpick={(id) => goTo(swapExercise(session, exercise, id, uid))}
							/>
						{/if}
						{#if byAthlete(exercise) && !replacement}
							<button
								type="button"
								class={['btn', !exercise.replaces && 'btn-danger']}
								onclick={() => askDrop(exercise)}
							>
								{exercise.replaces ? 'Undo swap' : 'Remove exercise'}<span class="sr-only">
									, {name}
								</span>
							</button>
						{/if}
					</div>

					<div class="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
						<button
							id="add-{exercise.id}"
							type="button"
							class="btn"
							onclick={() => addSet(exercise)}
						>
							<Plus size={16} />Add set
						</button>
						<input
							class="input"
							aria-label="Notes for {name}"
							placeholder="Notes for this exercise"
							bind:value={exercise.notes}
						/>
					</div>
				</fieldset>
			{/if}
		{/each}

		<div id="add-exercise" class="grid">
			<ExercisePicker
				label="Add an exercise to this workout"
				onpick={(id) => goTo(addExercise(session, id, uid))}
			/>
		</div>

		<section class="panel" aria-label="Check-in">
			<CheckIn {session} ensure={() => session} />
		</section>
	{/if}

	<div class="flex flex-wrap justify-between gap-2">
		{#if !store.isCoach}
			<button type="button" class="btn btn-danger" onclick={() => (discarding = true)}>
				Delete workout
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
		bind:open={confirmingRemove}
		title="Remove this set?"
		body="What was entered for it and its video are deleted. This cannot be undone."
		action="Remove set"
		danger
		onconfirm={removeSet}
	/>
	<Confirm
		bind:open={confirmingDrop}
		title={dropping?.replaces ? 'Undo this swap?' : 'Remove this exercise?'}
		body="What was entered for it and its videos are deleted. This cannot be undone."
		action={dropping?.replaces ? 'Undo swap' : 'Remove exercise'}
		danger
		onconfirm={drop}
	/>
	<Confirm
		bind:open={finishing}
		title="Finish this workout?"
		body={open
			? `${open} unfinished ${open === 1 ? 'set' : 'sets'} will be marked as skipped.`
			: 'Every set is accounted for.'}
		action="Finish workout"
		onconfirm={finish}
	/>
	<Confirm
		bind:open={discarding}
		title="Delete this workout?"
		body="The logged sets and their videos are deleted. This cannot be undone."
		action="Delete workout"
		danger
		onconfirm={discard}
	/>
{/if}
