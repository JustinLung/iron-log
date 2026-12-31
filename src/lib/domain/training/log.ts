import { blockStatus, resolveWeight } from './calc.ts';
import { parseDate, weekStart } from '../date.ts';
import type { Rounding } from '../units.ts';
import type {
	Athlete,
	Block,
	Day,
	ExerciseDef,
	LoggedExercise,
	LoggedSet,
	PrescribedSet,
	ProgramExercise,
	Session,
	Week
} from '../types.ts';

/** Turn a prescribed day into the sets a session logs. */
export function toLogged(
	day: Day,
	weightOf: (set: PrescribedSet, exercise: ProgramExercise) => number | null
) {
	return day.exercises.map((ex) => ({
		id: `log-${ex.id}`,
		exerciseId: ex.exerciseId,
		restSec: ex.restSec,
		tempo: ex.tempo,
		coachNotes: ex.notes,
		notes: '',
		sets: ex.sets.flatMap((set) =>
			Array.from({ length: set.sets }, (_, n): LoggedSet => ({
				id: `log-${set.id}-${n}`,
				type: set.type,
				targetReps: set.reps,
				targetWeight: weightOf(set, ex),
				targetRpe: set.rpe,
				...(set.velocity != null && { targetVelocity: set.velocity }),
				weight: null,
				reps: null,
				rpe: null,
				status: 'pending'
			}))
		)
	}));
}

/** A planned day as the athlete will log it, with percentages worked out to weights. */
export function prescribe(
	day: Day,
	exercises: ExerciseDef[],
	athlete: Athlete,
	rounding: Rounding
) {
	const category = new Map(exercises.map((e) => [e.id, e.category]));
	return toLogged(day, (set, ex) =>
		resolveWeight(set, category.get(ex.exerciseId), athlete, rounding)
	);
}

/**
 * Weight, reps and RPE make a set done; there is nothing else to tick. A weight of 0 counts.
 * `entered` is what was just typed: emptying a field takes a done set back.
 */
export function settle(set: LoggedSet, entered: number | null) {
	if (entered === null) {
		if (set.status === 'done') set.status = 'pending';
	} else if (set.weight !== null && set.reps !== null && set.rpe !== null) {
		set.status = 'done';
	}
}

/**
 * Fills the empty weight and reps with what was planned, `load` standing in where no weight was.
 * RPE stays the athlete's to judge, and so do the reps of an AMRAP set.
 */
export function fillPlanned(set: LoggedSet, load: number | null = null) {
	set.weight ??= set.targetWeight ?? load;
	if (set.type !== 'amrap' && set.targetReps) set.reps ??= set.targetReps;
}

/** Nothing is left to do and something was skipped, so the exercise can be unskipped. */
export const isSkipped = (sets: LoggedSet[]) =>
	sets.every((s) => s.status !== 'pending') &&
	sets.some((s) => s.status === 'skipped' && !swappedOut(s));

/** Skips the sets still to do, or takes the skipped ones back. A done set stays done. */
export function toggleSkipped(sets: LoggedSet[]) {
	const from = isSkipped(sets) ? 'skipped' : 'pending';
	for (const set of sets) {
		if (set.status !== from || swappedOut(set)) continue;
		set.status = from === 'skipped' ? 'pending' : 'skipped';
		// Filled in before it was skipped, so it is done again.
		if (set.status === 'pending') settle(set, set.rpe);
	}
}

/** Left out of the set counts: its place was taken by another exercise. */
export const swappedOut = (set: LoggedSet) => !!set.swapped && set.status === 'skipped';

export const countedSets = (exercise: LoggedExercise) =>
	exercise.sets.filter((s) => !swappedOut(s));

/** Something was entered for the set, so removing it loses something. */
export const hasEntry = (set: LoggedSet) =>
	set.weight !== null || set.reps !== null || set.rpe !== null || !!set.video;

/** Not from the program: the athlete added it or swapped it in. */
export const byAthlete = (exercise: LoggedExercise) => !!(exercise.added || exercise.replaces);

/** Nothing planned to go by: 0 reps means no target. */
const openSet = (id: string, from?: LoggedSet): LoggedSet => ({
	id,
	type: from?.type ?? 'working',
	targetReps: from?.targetReps ?? 0,
	// A weight or velocity planned for one exercise says nothing about another.
	targetWeight: null,
	targetRpe: from?.targetRpe ?? null,
	weight: null,
	reps: null,
	rpe: null,
	status: 'pending',
	extra: true
});

const newExercise = (id: string, exerciseId: string, sets: LoggedSet[]): LoggedExercise => ({
	id,
	exerciseId,
	restSec: 150,
	tempo: '',
	coachNotes: '',
	notes: '',
	sets
});

export const originalOf = (session: Session, exercise: LoggedExercise) =>
	session.exercises.find((e) => e.id === exercise.replaces);

export const replacementOf = (session: Session, exercise: LoggedExercise) =>
	session.exercises.find((e) => e.replaces === exercise.id);

export function addExercise(session: Session, exerciseId: string, newId: () => string) {
	const added = { ...newExercise(newId(), exerciseId, [openSet(newId())]), added: true };
	session.exercises.push(added);
	return added.id;
}

/**
 * Puts another exercise in place of the sets still to do. What was planned stays in the log, with
 * what was already done, so that the coach can see it and the swap can be taken back.
 * Returns the id of the exercise to go on with.
 */
export function swapExercise(
	session: Session,
	exercise: LoggedExercise,
	exerciseId: string,
	newId: () => string
) {
	const pending = exercise.sets.filter((s) => s.status === 'pending');
	if (!pending.length || exercise.exerciseId === exerciseId) return exercise.id;
	const untouched = exercise.sets.every((s) => s.status === 'pending' && !hasEntry(s));
	// Changing one's mind before doing any of it leaves no trace.
	if (untouched && byAthlete(exercise)) {
		const original = originalOf(session, exercise);
		if (original?.exerciseId === exerciseId) {
			removeExercise(session, exercise);
			return original.id;
		}
		exercise.exerciseId = exerciseId;
		return exercise.id;
	}
	const replacement = {
		...newExercise(
			newId(),
			exerciseId,
			pending.map((set) => openSet(newId(), set))
		),
		restSec: exercise.restSec,
		replaces: exercise.id
	};
	for (const set of pending) {
		set.status = 'skipped';
		set.swapped = true;
	}
	session.exercises.splice(session.exercises.indexOf(exercise) + 1, 0, replacement);
	return replacement.id;
}

/** Takes back an added or swapped-in exercise. What it replaced is to be done again. */
export function removeExercise(session: Session, exercise: LoggedExercise) {
	const original = originalOf(session, exercise);
	session.exercises = session.exercises.filter((e) => e.id !== exercise.id);
	for (const set of original?.sets ?? []) {
		if (!swappedOut(set)) continue;
		delete set.swapped;
		// A finished workout has nothing left to do, so there they stay skipped.
		if (session.status !== 'in_progress') continue;
		set.status = 'pending';
		settle(set, set.rpe);
	}
}

/**
 * A day is done once its workout is finished, or once no planned set is left to do and at least one
 * was done: ticking off or skipping the last one is enough, without "Finish day".
 */
export function dayDone(sessions: Session[], day: Day) {
	return sessions.some((session) => {
		if (session.dayId !== day.id) return false;
		if (session.status === 'completed') return true;
		const sets = session.exercises.flatMap((e) => e.sets);
		return (
			day.exercises.every((planned) =>
				session.exercises.some((e) => e.id === `log-${planned.id}`)
			) &&
			sets.every((set) => set.status !== 'pending') &&
			sets.some((set) => set.status === 'done')
		);
	});
}

/** Finished once no set is left to do: done if any was, else skipped. */
export function exerciseResult(sets: LoggedSet[] | undefined) {
	if (!sets?.length || sets.some((s) => s.status === 'pending')) return;
	return sets.some((s) => s.status === 'done') ? 'done' : 'skipped';
}

/**
 * How many of a day's planned exercises are done. One swapped in counts for the one it replaced,
 * and one the athlete added counts for none.
 */
export function plannedDone(day: Day, session: Session | undefined) {
	if (!session) return 0;
	return day.exercises.filter((planned) => {
		const sets: LoggedSet[] = [];
		let logged = session.exercises.find((e) => e.id === `log-${planned.id}`);
		while (logged) {
			sets.push(...countedSets(logged));
			logged = replacementOf(session, logged);
		}
		return exerciseResult(sets) === 'done';
	}).length;
}

/** How many of a week's days are done. A week with no days is never complete. */
export function weekProgress(sessions: Session[], { days }: Week) {
	const done = days.filter((d) => dayDone(sessions, d)).length;
	return { done, total: days.length, complete: !!days.length && done === days.length };
}

/** The week of a block that a date falls in, or -1 outside the block. A missed day holds nothing back. */
export function currentWeek(block: Pick<Block, 'startDate' | 'weeks'>, todayIso: string) {
	if (blockStatus(block, todayIso) !== 'active') return -1;
	const ms =
		parseDate(weekStart(todayIso)).getTime() - parseDate(weekStart(block.startDate)).getTime();
	// Rounded, because a week with a clock change in it is an hour short or long.
	return Math.round(ms / 604_800_000);
}

/** The latest finished attempt at an exercise, up to a date and outside the day being looked at. */
export function lastTime(sessions: Session[], exerciseId: string, date: string, dayId: string) {
	const earlier = sessions
		.filter((s) => s.status === 'completed' && s.dayId !== dayId && s.date <= date)
		.sort((a, b) => b.date.localeCompare(a.date));
	for (const session of earlier) {
		const exercise = session.exercises.find(
			(e) => e.exerciseId === exerciseId && e.sets.some((s) => s.status === 'done')
		);
		if (exercise) return { session, exercise };
	}
}

export const sameProtocol = (a: LoggedSet[], b: LoggedSet[]) =>
	a.length === b.length &&
	a.every((set, i) => set.targetReps === b[i].targetReps && set.targetRpe === b[i].targetRpe);

/** Closes a workout: a set filled in but never settled is done, any other open one skipped. */
export function finishSession(session: Session, now: number) {
	for (const exercise of session.exercises) {
		for (const set of exercise.sets) {
			if (set.status !== 'pending') continue;
			settle(set, set.rpe);
			if (set.status === 'pending') set.status = 'skipped';
		}
	}
	if (session.status === 'in_progress' && session.startedAt) {
		session.durationMin = Math.round((now - session.startedAt) / 60000);
	}
	session.status = 'completed';
}
