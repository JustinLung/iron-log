import { COMPETITION_ID, LIFTS } from '../types.ts';
import type {
	Athlete,
	Block,
	Category,
	Competition,
	Db,
	Lift,
	LoggedExercise,
	LoggedSet,
	PrescribedSet,
	Program,
	Session,
	Unit,
	Week
} from '../types.ts';
import { addDays, weekStart } from '../date.ts';
import { formatWeight, roundWeight, type Rounding } from '../units.ts';

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/** Epley. A single is its own 1RM. */
export function e1rm(weight: number, reps: number): number {
	if (weight <= 0 || reps <= 0) return 0;
	return reps === 1 ? weight : weight * (1 + reps / 30);
}

/** Estimates from longer sets than this, reps left in reserve included, are too loose to use. */
const MAX_REPS_TO_FAILURE = 12;

/** The 1RM a logged set points to, with RPE read as reps left in reserve. 0 when it says nothing. */
export function estimate1rm({ status, weight, reps, rpe }: LoggedSet) {
	if (status !== 'done' || !weight || !reps) return 0;
	const toFailure = reps + (rpe == null ? 0 : 10 - rpe);
	return toFailure <= MAX_REPS_TO_FAILURE ? e1rm(weight, toFailure) : 0;
}

/** A percentage is of the training max for the exercise's category, so variations use it too. */
export function resolveWeight(
	set: PrescribedSet,
	category: Category | null | undefined,
	athlete: Athlete,
	rounding: Rounding
): number | null {
	if (set.percent !== null && category && category !== 'accessory') {
		return roundWeight((athlete.trainingMax[category] * set.percent) / 100, rounding);
	}
	return set.weight;
}

export const setVolume = (set: LoggedSet) =>
	set.status === 'done' ? (set.weight ?? 0) * (set.reps ?? 0) : 0;

export const exerciseVolume = (exercise: LoggedExercise) =>
	exercise.sets.reduce((sum, set) => sum + setVolume(set), 0);

export const sessionVolume = (session: Session) =>
	session.exercises.reduce((sum, ex) => sum + exerciseVolume(ex), 0);

export const weekLabel = (block: { name: string }, index: number) =>
	`${block.name}, week ${index + 1}`;

export const completedSessions = (sessions: Session[]) =>
	sessions.filter((s) => s.status === 'completed').sort((a, b) => a.date.localeCompare(b.date));

export type Point = { date: string; value: number };

/** A day's best estimate, with the set it was read from. */
export type BestSet = Point & { weight: number; reps: number };

/** Best estimated 1RM per training day for the competition variation of a lift. */
export function e1rmSets(sessions: Session[], lift: Lift): BestSet[] {
	const points: BestSet[] = [];
	for (const session of completedSessions(sessions)) {
		let best: BestSet | undefined;
		for (const exercise of session.exercises) {
			if (exercise.exerciseId !== COMPETITION_ID[lift]) continue;
			for (const set of exercise.sets) {
				const value = round1(estimate1rm(set));
				if (value <= (best?.value ?? 0)) continue;
				best = { date: session.date, value, weight: set.weight!, reps: set.reps! };
			}
		}
		if (!best) continue;
		// Sessions come in date order, so another on the same day is the point just added.
		const last = points.at(-1);
		if (last?.date !== session.date) points.push(best);
		else if (best.value > last.value) points[points.length - 1] = best;
	}
	return points;
}

export const e1rmSeries = (sessions: Session[], lift: Lift): Point[] =>
	e1rmSets(sessions, lift).map(({ date, value }) => ({ date, value }));

/**
 * Weekly best per lift, carried forward, so light weeks and secondary days do not
 * draw as losses. The total appears once all three lifts have a value.
 */
export function weeklyE1rm(sessions: Session[]) {
	const byWeek = new Map<string, Partial<Record<Lift, number>>>();
	for (const lift of LIFTS) {
		for (const point of e1rmSeries(sessions, lift)) {
			const week = weekStart(point.date);
			const row = byWeek.get(week) ?? {};
			row[lift] = Math.max(row[lift] ?? 0, point.value);
			byWeek.set(week, row);
		}
	}
	const last: Partial<Record<Lift, number>> = {};
	return [...byWeek.keys()].sort().map((week) => {
		Object.assign(last, byWeek.get(week));
		const { squat, bench, deadlift } = last;
		const total = squat && bench && deadlift ? round1(squat + bench + deadlift) : undefined;
		return { week, squat, bench, deadlift, total };
	});
}

/**
 * Weeks planned lighter than the one before, read off the prescription: every
 * competition lift present in both weeks drops by at least 5% within a block.
 */
export function deloadWeeks(programs: Program[]): Set<string> {
	const comps = new Set(Object.values(COMPETITION_ID));
	const loads = (week: Week) => {
		const top = new Map<string, number>();
		for (const ex of week.days.flatMap((d) => d.exercises)) {
			if (!comps.has(ex.exerciseId)) continue;
			const load = Math.max(0, ...ex.sets.map((s) => s.percent ?? s.weight ?? 0));
			top.set(ex.exerciseId, Math.max(load, top.get(ex.exerciseId) ?? 0));
		}
		return top;
	};
	const out = new Set<string>();
	for (const block of programs.flatMap((p) => p.blocks)) {
		block.weeks.forEach((week, i) => {
			if (!i) return;
			const before = loads(block.weeks[i - 1]);
			const shared = [...loads(week)].filter(([id]) => before.get(id));
			if (shared.length && shared.every(([id, load]) => load <= before.get(id)! * 0.95)) {
				out.add(weekStart(addDays(block.startDate, i * 7)));
			}
		});
	}
	return out;
}

export type VolumeFilter = 'total' | Lift;

export function weeklyVolume(
	db: Pick<Db, 'sessions' | 'exercises'>,
	filter: VolumeFilter
): Point[] {
	const category = new Map(db.exercises.map((e) => [e.id, e.category]));
	const weeks = new Map<string, number>();
	for (const session of completedSessions(db.sessions)) {
		const week = weekStart(session.date);
		let volume = 0;
		for (const exercise of session.exercises) {
			if (filter !== 'total' && category.get(exercise.exerciseId) !== filter) continue;
			volume += exerciseVolume(exercise);
		}
		weeks.set(week, (weeks.get(week) ?? 0) + volume);
	}
	return [...weeks].map(([date, value]) => ({ date, value: Math.round(value) }));
}

export function volumeBy(db: Pick<Db, 'exercises'>, sessions: Session[], key: 'name' | 'muscles') {
	const defs = new Map(db.exercises.map((e) => [e.id, e]));
	const totals = new Map<string, number>();
	for (const session of completedSessions(sessions)) {
		for (const exercise of session.exercises) {
			const label = defs.get(exercise.exerciseId)?.[key] ?? 'Unknown';
			const volume = exerciseVolume(exercise);
			if (volume > 0) totals.set(label, (totals.get(label) ?? 0) + volume);
		}
	}
	return [...totals]
		.map(([label, value]) => ({ label, value: Math.round(value) }))
		.sort((a, b) => b.value - a.value);
}

const mean = (values: number[]) =>
	values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : 0;

/** Only sets with both a prescribed and an actual RPE count, so the two averages compare. */
export function rpeStats(sessions: Session[]) {
	const byExercise = new Map<string, { actual: number[]; target: number[] }>();
	const byWeek = new Map<string, { actual: number[]; target: number[] }>();
	for (const session of completedSessions(sessions)) {
		for (const exercise of session.exercises) {
			for (const set of exercise.sets) {
				if (set.status !== 'done' || set.rpe === null || set.targetRpe === null) continue;
				for (const [map, key] of [
					[byExercise, exercise.exerciseId],
					[byWeek, weekStart(session.date)]
				] as const) {
					const row = map.get(key) ?? { actual: [], target: [] };
					row.actual.push(set.rpe);
					row.target.push(set.targetRpe);
					map.set(key, row);
				}
			}
		}
	}
	const summarise = (map: typeof byWeek) =>
		[...map].map(([key, v]) => ({
			key,
			actual: mean(v.actual),
			target: mean(v.target),
			sets: v.actual.length
		}));
	return { byExercise: summarise(byExercise), byWeek: summarise(byWeek) };
}

export type Planned = {
	date: string;
	dayId: string;
	name: string;
	week: string;
	exercises: number;
	durationMin: number;
};

const programDays = (program: Program): Planned[] =>
	program.blocks.flatMap((block) =>
		block.weeks.flatMap((week, w) =>
			week.days.map((day) => ({
				date: addDays(weekStart(block.startDate), w * 7 + day.weekday),
				dayId: day.id,
				name: day.name,
				week: weekLabel(block, w),
				exercises: day.exercises.length,
				durationMin: day.durationMin
			}))
		)
	);

/** Archiving takes a program off the plan from then on; what was already past stays on it. */
function stillPlanned(program: Program): Planned[] {
	if (!program.archived) return programDays(program);
	const until = program.archivedAt;
	return until ? programDays(program).filter((d) => d.date < until) : [];
}

export const plannedSessions = (db: Db): Planned[] =>
	db.programs.flatMap(stillPlanned).sort((a, b) => a.date.localeCompare(b.date));

export function setArchived(program: Program, archived: boolean, todayIso: string) {
	program.archived = archived;
	if (archived) program.archivedAt = todayIso;
	else delete program.archivedAt;
}

/** A planned day is missed when it is past and nothing was logged, or it was skipped. */
export function consistency(db: Db, from: string, todayIso: string) {
	const logged = new Map(db.sessions.map((s) => [s.dayId, s.status]));
	const weeks = new Map<string, { done: number; missed: number }>();
	const add = (date: string, key: 'done' | 'missed') => {
		const week = weekStart(date);
		const row = weeks.get(week) ?? { done: 0, missed: 0 };
		row[key]++;
		weeks.set(week, row);
	};
	for (const session of db.sessions) {
		if (session.date < from || session.date > todayIso) continue;
		if (session.status === 'completed') add(session.date, 'done');
		if (session.status === 'skipped') add(session.date, 'missed');
	}
	for (const plan of plannedSessions(db)) {
		if (plan.date >= from && plan.date < todayIso && !logged.has(plan.dayId)) {
			add(plan.date, 'missed');
		}
	}
	const rows = [...weeks]
		.map(([week, v]) => ({ week, ...v }))
		.sort((a, b) => a.week.localeCompare(b.week));
	const done = rows.reduce((s, r) => s + r.done, 0);
	const missed = rows.reduce((s, r) => s + r.missed, 0);
	return {
		rows,
		done,
		missed,
		perWeek: rows.length ? round1(done / rows.length) : 0,
		percent: done + missed ? Math.round((done / (done + missed)) * 100) : 0
	};
}

export function bestAttempt(competition: Competition, lift: Lift): number {
	return Math.max(
		0,
		...competition.attempts[lift].filter((a) => a.result === 'good').map((a) => a.weight ?? 0)
	);
}

/** A meet total only exists with a good attempt in all three lifts. */
export function meetTotal(competition: Competition): number {
	const bests = LIFTS.map((lift) => bestAttempt(competition, lift));
	return bests.every((b) => b > 0) ? bests.reduce((a, b) => a + b, 0) : 0;
}

/** Meets that produced a total, oldest first. */
export const scoredMeets = (competitions: Competition[]) =>
	competitions.filter((c) => meetTotal(c) > 0).sort((a, b) => a.date.localeCompare(b.date));

const poly = (x: number, coefficients: number[]) =>
	coefficients.reduce((sum, c, i) => sum + c * x ** i, 0);

export function dots(total: number, bodyweight: number, sex: Athlete['sex']): number {
	const male = [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093];
	const female = [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706];
	const bw = Math.min(Math.max(bodyweight, 40), sex === 'male' ? 210 : 150);
	return round1((total * 500) / poly(bw, sex === 'male' ? male : female));
}

/** The original Wilks formula, not the 2020 revision. */
export function wilks(total: number, bodyweight: number, sex: Athlete['sex']): number {
	const male = [-216.0475144, 16.2606339, -0.002388645, -0.00113732, 7.01863e-6, -1.291e-8];
	const female = [
		594.31747775582, -27.23842536447, 0.82112226871, -0.00930733913, 4.731582e-5, -9.054e-8
	];
	return round1((total * 500) / poly(bodyweight, sex === 'male' ? male : female));
}

/**
 * The newest check-in weight up to `asOf`, and the newest one at least four weeks older than it.
 */
export function bodyweightTrend(sessions: Session[], asOf: string) {
	const entries = sessions
		.flatMap((s) => (s.bodyweight && s.date <= asOf ? [{ date: s.date, value: s.bodyweight }] : []))
		.toSorted((a, b) => a.date.localeCompare(b.date));
	const latest = entries.at(-1);
	const cutoff = latest && addDays(latest.date, -28);
	return { latest, previous: cutoff ? entries.findLast((e) => e.date <= cutoff) : undefined };
}

type Speeds = Pick<LoggedSet, 'velocity' | 'lastVelocity' | 'targetVelocity'>;

const velocityTarget = (target: number | null | undefined, show: boolean) =>
	show && target != null ? `, ${target} m/s` : '';

/** A program row in short, such as "3×5 @8 RPE, 0.5 m/s". */
export const rowLabel = (row: PrescribedSet, showVelocity: boolean) =>
	`${row.sets}×${row.reps}${row.rpe === null ? '' : ` @${row.rpe} RPE`}` +
	velocityTarget(row.velocity, showVelocity);

/** What a logged set was meant to be. */
export const targetLabel = (set: LoggedSet, showVelocity: boolean, unit?: Unit) =>
	(set.targetReps ? `${set.targetReps} reps` : 'No rep target') +
	(set.targetWeight === null ? '' : ` at ${formatWeight(set.targetWeight, unit)}`) +
	(set.targetRpe === null ? '' : `, RPE ${set.targetRpe}`) +
	velocityTarget(set.targetVelocity, showVelocity);

/** How much slower the last rep was than the best, in whole percent. */
export function velocityLoss({ velocity, lastVelocity }: Speeds) {
	if (velocity == null || lastVelocity == null || lastVelocity > velocity) return null;
	return Math.round((1 - lastVelocity / velocity) * 100);
}

/** Smaller differences from the target are within what a velocity sensor can tell apart. */
const VELOCITY_MARGIN = 0.05;

/** What is worth pointing out about a set's velocities, or nothing. */
export function velocityNotes(set: Speeds) {
	const notes: string[] = [];
	const { velocity, lastVelocity, targetVelocity } = set;
	if (velocity != null && targetVelocity != null) {
		// Rounded first, so that 0.5 against 0.45 is not 0.04999 short of the margin.
		const gap = Math.round((velocity - targetVelocity) * 100) / 100;
		if (Math.abs(gap) >= VELOCITY_MARGIN) {
			notes.push(`${Math.abs(gap)} m/s ${gap > 0 ? 'faster' : 'slower'} than target`);
		}
	}
	if (velocity != null && lastVelocity != null && lastVelocity > velocity) {
		notes.push('Last rep is faster than the best rep');
	}
	return notes;
}

type Dated = Pick<Block, 'startDate' | 'weeks'>;

/** Read off the dates, so that the next block takes over without anyone saying so. */
export function blockStatus({ startDate, weeks }: Dated, todayIso: string): Block['status'] {
	const first = weekStart(startDate);
	if (todayIso < first) return 'planned';
	return todayIso < addDays(first, weeks.length * 7) ? 'active' : 'completed';
}

/** Moves every block along with the start date, keeping the gaps between them. */
export function moveProgram(program: Program, startDate: string) {
	program.startDate = startDate;
	if (!program.blocks.length) return;
	const first = program.blocks.map((b) => weekStart(b.startDate)).sort()[0];
	const days = Math.round((Date.parse(weekStart(startDate)) - Date.parse(first)) / 86_400_000);
	for (const block of program.blocks) block.startDate = addDays(weekStart(block.startDate), days);
}

/** How far back a set still says something about current strength. */
const RECENT_DAYS = 42;
/**
 * A load for a set prescribed by RPE alone, from the best recent set of the same exercise. RPE is
 * read as reps left in reserve, and Epley turns reps to failure into a share of the 1RM.
 */
export function suggestLoad(
	sessions: Session[],
	exerciseId: string,
	set: Pick<LoggedSet, 'type' | 'targetReps' | 'targetRpe' | 'targetWeight'>,
	{ date, rounding, skip }: { date: string; rounding: Rounding; skip?: string }
): number | null {
	if (set.targetWeight !== null || set.targetRpe === null || set.type === 'warmup') return null;
	const from = addDays(date, -RECENT_DAYS);
	let best = 0;
	for (const session of completedSessions(sessions)) {
		if (session.id === skip || session.date < from || session.date > date) continue;
		for (const exercise of session.exercises) {
			if (exercise.exerciseId !== exerciseId) continue;
			for (const done of exercise.sets) best = Math.max(best, estimate1rm(done));
		}
	}
	if (!best) return null;
	return roundWeight(best / e1rm(1, set.targetReps + 10 - set.targetRpe), rounding) || null;
}

export type LoggedRecord = {
	id: string;
	kind: 'gym' | 'rep' | 'volume';
	weight: number;
	reps: number;
	date: string;
};

/**
 * Personal records found in the logged sets of a competition lift, warm-ups aside: the heaviest
 * weight, the heaviest for each number of reps from 2 to 10, and the most weight times reps in one
 * set. Each is listed on the day it was first beaten.
 */
export function loggedRecords(sessions: Session[], lift: Lift): LoggedRecord[] {
	const best = new Map<string, number>();
	// Keyed by id, so that a better set later the same day replaces the earlier one.
	const records = new Map<string, LoggedRecord>();
	for (const { date, exercises } of completedSessions(sessions)) {
		for (const exercise of exercises) {
			if (exercise.exerciseId !== COMPETITION_ID[lift]) continue;
			for (const set of exercise.sets) {
				const { status, type, weight, reps } = set;
				if (status !== 'done' || type === 'warmup' || !weight || !reps) continue;
				const offer = (series: string, kind: LoggedRecord['kind'], score: number) => {
					if (score <= (best.get(series) ?? 0)) return;
					best.set(series, score);
					const id = `${series}-${date}`;
					records.set(id, { id, kind, weight, reps, date });
				};
				// More reps breaks a tie between equal weights, without counting as a new record.
				offer('gym', 'gym', weight);
				if (reps >= 2 && reps <= 10) offer(`rep${reps}`, 'rep', weight);
				offer('volume', 'volume', setVolume(set));
			}
		}
	}
	return [...records.values()];
}
