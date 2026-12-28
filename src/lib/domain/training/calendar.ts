import { countedSets, swappedOut } from './log.ts';
import { plannedSessions, resolveWeight } from './calc.ts';
import { addDays, weekStart } from '../date.ts';
import type { Block, Db, Session, SetType, Unit } from '../types.ts';
import { formatWeight, toUnit } from '../units.ts';

export type CalendarStatus = 'done' | 'in_progress' | 'skipped' | 'missed' | 'today' | 'planned';

export type CalendarEntry = {
	key: string;
	date: string;
	name: string;
	status: CalendarStatus;
	dayId: string | null;
	sessionId?: string;
	durationMin: number;
	/** The first exercise's main set: what was lifted once logged, otherwise the target. */
	headline: string;
	exercises: { name: string; sets: string }[];
};

type SetLine = {
	type: SetType;
	count: number;
	reps: number;
	weight: number | null;
	rpe: number | null;
};

type Row = { count: number; reps: number; weight: number | null; rpe: number[] };

function describe({ count, reps, weight, rpe }: Row, unit?: Unit): string {
	const [low, high] = [Math.min(...rpe), Math.max(...rpe)];
	return (
		`${count}×${reps}` +
		(weight === null ? '' : ` @ ${formatWeight(weight, unit)}`) +
		(rpe.length ? `, RPE ${low === high ? low : `${low}–${high}`}` : '')
	);
}

/** Warm-ups are left out; sets in a row at the same reps and weight are counted together. */
export function summariseSets(sets: SetLine[], unit?: Unit): string {
	const rows: Row[] = [];
	for (const set of sets) {
		if (set.type === 'warmup') continue;
		const rpe = set.rpe === null ? [] : [set.rpe];
		const last = rows.at(-1);
		if (last && last.reps === set.reps && last.weight === set.weight) {
			last.count += set.count;
			last.rpe.push(...rpe);
		} else rows.push({ count: set.count, reps: set.reps, weight: set.weight, rpe });
	}
	return rows.map((row) => describe(row, unit)).join(', then ');
}

function headlineOf(sets: SetLine[], unit?: Unit): string {
	const work = sets.filter((s) => s.type !== 'warmup');
	const top =
		work.find((s) => s.type === 'top') ??
		work.toSorted((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0];
	if (!top) return '';
	return top.weight === null
		? `${top.count} × ${top.reps}`
		: `${toUnit(top.weight, unit)} × ${top.reps}`;
}

/** "Primary squat and lower body" reads as a "Primary" tag on "Squat + lower body". */
export function splitName(name: string): { rank: string; title: string } {
	const match = /^(primary|secondary)\s+(.+)$/i.exec(name);
	if (!match) return { rank: '', title: name };
	const title = match[2].replace(/\s+and\s+/i, ' + ');
	return { rank: match[1], title: title[0].toUpperCase() + title.slice(1) };
}

/** Logged sessions on the day they happened, unlogged planned days on their planned date. */
export function calendarEntries(db: Db, todayIso: string): Map<string, CalendarEntry[]> {
	const names = new Map(db.exercises.map((e) => [e.id, e.name]));
	const categories = new Map(db.exercises.map((e) => [e.id, e.category]));
	const nameOf = (id: string) => names.get(id) ?? 'Unknown exercise';
	const byDate = new Map<string, CalendarEntry[]>();
	const add = (entry: CalendarEntry) => {
		const list = byDate.get(entry.date);
		if (list) list.push(entry);
		else byDate.set(entry.date, [entry]);
	};

	const logged = (session: Session): CalendarEntry => {
		// One swapped out before any of it was done has nothing to show.
		const kept = session.exercises.filter((ex) => !ex.sets.length || countedSets(ex).length);
		const exercises = kept.map((ex) => ({
			name: nameOf(ex.exerciseId),
			lines: ex.sets
				.filter(
					(s) =>
						s.status === 'done' ||
						(session.status === 'in_progress' && !swappedOut(s) && (s.reps ?? s.targetReps) > 0)
				)
				.map((s) => ({
					type: s.type,
					count: 1,
					reps: s.reps ?? s.targetReps,
					weight: s.weight ?? s.targetWeight,
					rpe: s.rpe ?? s.targetRpe
				}))
		}));
		return {
			key: session.id,
			date: session.date,
			name: session.name,
			status: session.status === 'completed' ? 'done' : session.status,
			dayId: session.dayId,
			sessionId: session.id,
			durationMin: session.durationMin,
			headline: headlineOf(exercises[0]?.lines ?? [], db.settings.unit),
			exercises: exercises.map((e) => ({
				name: e.name,
				sets: summariseSets(e.lines, db.settings.unit)
			}))
		};
	};
	for (const session of db.sessions) add(logged(session));

	const done = new Set(db.sessions.map((s) => s.dayId));
	const days = new Map(
		db.programs
			.flatMap((p) => p.blocks.flatMap((b) => b.weeks.flatMap((w) => w.days)))
			.map((d) => [d.id, d])
	);
	for (const plan of plannedSessions(db)) {
		if (done.has(plan.dayId)) continue;
		const exercises = days.get(plan.dayId)!.exercises.map((ex) => {
			const category = categories.get(ex.exerciseId);
			return {
				name: nameOf(ex.exerciseId),
				lines: ex.sets.map((s) => ({
					type: s.type,
					count: s.sets,
					reps: s.reps,
					weight: resolveWeight(s, category, db.athlete, db.settings),
					rpe: s.rpe
				}))
			};
		});
		add({
			key: plan.dayId,
			date: plan.date,
			name: plan.name,
			status: plan.date < todayIso ? 'missed' : plan.date === todayIso ? 'today' : 'planned',
			dayId: plan.dayId,
			durationMin: plan.durationMin,
			headline: headlineOf(exercises[0]?.lines ?? [], db.settings.unit),
			exercises: exercises.map((e) => ({
				name: e.name,
				sets: summariseSets(e.lines, db.settings.unit)
			}))
		});
	}
	return byDate;
}

/** The block of a running program that covers the week, and which of its weeks it is. */
export function blockWeek(
	db: Pick<Db, 'programs'>,
	monday: string
): { block: Block; number: number } | undefined {
	for (const program of db.programs) {
		if (program.archived) continue;
		for (const block of program.blocks) {
			const first = weekStart(block.startDate);
			const index = block.weeks.findIndex((_, i) => addDays(first, i * 7) === monday);
			if (index >= 0) return { block, number: index + 1 };
		}
	}
}

export function tally(entries: CalendarEntry[]) {
	const count = (...statuses: CalendarStatus[]) =>
		entries.filter((e) => statuses.includes(e.status)).length;
	return {
		done: count('done'),
		missed: count('missed', 'skipped'),
		left: count('today', 'planned', 'in_progress')
	};
}

/** The tally in words, leaving out what there is none of. Each part stays on one line. */
export function tallyParts(entries: CalendarEntry[], leftLabel: string) {
	const { done, missed, left } = tally(entries);
	const part = (count: number, label: string) =>
		count ? `${count} ${label}`.replaceAll(' ', '\u00a0') : '';
	return [part(done, 'done'), part(missed, 'missed'), part(left, leftLabel)].filter(Boolean);
}
