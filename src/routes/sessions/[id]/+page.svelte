<script lang="ts">
	import { volume } from '#lib/utils/units.ts';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ExerciseCard from '#lib/components/workout/ExerciseCard.svelte';
	import CheckIn from '#lib/components/workout/CheckIn.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import RestTimer from '#lib/components/workout/RestTimer.svelte';
	import SessionReadout from '#lib/components/workout/SessionReadout.svelte';
	import { sessionVolume } from '#lib/domain/training/calc.ts';
	import {
		addExercise,
		byAthlete,
		countedSets,
		fillPlanned,
		finishSession,
		hasEntry,
		removeExercise,
		replacementOf,
		settle,
		swapExercise,
		swappedOut
	} from '#lib/domain/training/log.ts';
	import ExercisePicker from '#lib/components/program/ExercisePicker.svelte';
	import { formatClock, formatDate } from '#lib/domain/date.ts';
	import { newsKey, replyKey, replySignature, signature } from '#lib/domain/coaching/news.ts';
	import { markSeen } from '#lib/state/seen.svelte.ts';
	import { readRest, writeRest } from '#lib/state/rest.ts';
	import { keepAwake } from '#lib/utils/wake.ts';
	import { type LoggedExercise, type LoggedSet } from '#lib/domain/types.ts';
	import { sessionVideoIds, setVideoIds } from '#lib/domain/video/video.ts';
	import { store, uid } from '#lib/store/db.svelte.ts';

	const session = $derived(store.db.sessions.find((s) => s.id === page.params.id));
	const sets = $derived(session?.exercises.flatMap(countedSets) ?? []);
	const done = $derived(sets.filter((s) => s.status === 'done').length);
	const open = $derived(sets.filter((s) => s.status === 'pending').length);
	const current = $derived(sets.find((s) => s.status === 'pending')?.id);
	const running = $derived(session?.status === 'in_progress');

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

	function useTarget(set: LoggedSet, exercise: LoggedExercise, load: number | null) {
		fillPlanned(set, load);
		entered(set, exercise, set.reps);
	}

	function enter(
		set: LoggedSet,
		exercise: LoggedExercise,
		patch: Partial<Pick<LoggedSet, 'weight' | 'reps' | 'rpe'>>,
		typed: number | null
	) {
		Object.assign(set, patch);
		entered(set, exercise, typed);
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
			<ExerciseCard
				{session}
				{exercise}
				bind:notes={exercise.notes}
				shownSets={exercise.sets.filter(visible)}
				phone={phone.current}
				{isOpen}
				{focus}
				{running}
				onshow={show}
				onentry={(set, patch, typed) => enter(set, exercise, patch, typed)}
				onuse={(set, load) => useTarget(set, exercise, load)}
				onskip={(set) => skip(set, exercise)}
				onremove={(set) => askRemove(set, exercise)}
				onadd={() => addSet(exercise)}
				onswap={(id) => goTo(swapExercise(session, exercise, id, uid))}
				ondrop={() => askDrop(exercise)}
			/>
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
