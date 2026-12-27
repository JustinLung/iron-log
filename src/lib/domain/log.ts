import { blockStatus, resolveWeight } from './calc.ts';
import { parseDate, weekStart } from './date.ts';
import type { Rounding } from './units.ts';
import type {
	Athlete,
	Block,
	Day,
	ExerciseDef,
	LoggedSet,
	PrescribedSet,
	ProgramExercise,
	Session
} from './types.ts';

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
	if (set.type !== 'amrap') set.reps ??= set.targetReps;
}

/** Nothing is left to do and something was skipped, so the exercise can be unskipped. */
export const isSkipped = (sets: LoggedSet[]) =>
	sets.every((s) => s.status !== 'pending') && sets.some((s) => s.status === 'skipped');

/** Skips the sets still to do, or takes the skipped ones back. A done set stays done. */
export function toggleSkipped(sets: LoggedSet[]) {
	const from = isSkipped(sets) ? 'skipped' : 'pending';
	for (const set of sets) {
		if (set.status !== from) continue;
		set.status = from === 'skipped' ? 'pending' : 'skipped';
		// Filled in before it was skipped, so it is done again.
		if (set.status === 'pending') settle(set, set.rpe);
	}
}

export const dayDone = (sessions: Session[], dayId: string) =>
	sessions.some((s) => s.dayId === dayId && s.status === 'completed');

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
