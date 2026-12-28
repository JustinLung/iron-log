/** Turns logs into the rows of supabase/migrations and back, and finds what changed. */
import { ZodError } from 'zod';
import {
	athleteSchema,
	commentSchema,
	competitionSchema,
	exerciseDefSchema,
	programSchema,
	recordSchema,
	sessionSchema,
	settingsSchema,
	type Db,
	type ExerciseDef
} from './types.ts';
import type { Role } from './workspace.ts';

export const TABLES = [
	'programs',
	'sessions',
	'records',
	'competitions',
	'custom_exercises',
	'comments'
] as const;
export const COLUMNS = ['profile', 'settings', 'training_max', 'velocity_tracking'] as const;
export type Table = (typeof TABLES)[number];
export type Column = (typeof COLUMNS)[number];
/** The columns of the athlete's row that the coach writes. The athlete writes the rest. */
const COACH_COLUMNS: Column[] = ['training_max', 'velocity_tracking'];

/** A row of an item table, or one column of the athlete's own row. */
export type Cell =
	| { athleteId: string; table: Table; id: string; value: string }
	| { athleteId: string; table: 'athletes'; id: Column; value: string };

/** Keyed so that two snapshots can be compared. */
export type Snapshot = Map<string, Cell>;

export type Change = Cell & {
	removed: boolean;
	/**
	 * What the database held when the change was made, null for nothing. Absent on changes queued
	 * before this was kept, which are sent unchecked.
	 */
	base?: string | null;
};

export const changeKey = (c: Cell) => `${c.athleteId}/${c.table}/${c.id}`;

export type AthleteRow = {
	id: string;
	profile: unknown;
	settings: unknown;
	training_max: unknown;
	/** Missing until migration 0002 has run. */
	velocity_tracking?: boolean;
};
export type ItemRows = Record<Table, unknown[]>;

export function snapshot(athletes: { id: string; log: Db }[]): Snapshot {
	const cells: Snapshot = new Map();
	const add = (cell: Cell) => cells.set(changeKey(cell), cell);
	for (const { id: athleteId, log } of athletes) {
		const { trainingMax, ...profile } = log.athlete;
		const column = (id: Column, data: unknown) =>
			add({ athleteId, table: 'athletes', id, value: JSON.stringify(data) });
		column('profile', profile);
		column('settings', log.settings);
		column('training_max', trainingMax);
		column('velocity_tracking', log.velocityTracking);

		const items = (table: Table, list: { id: string }[]) => {
			for (const item of list) add({ athleteId, table, id: item.id, value: JSON.stringify(item) });
		};
		items('programs', log.programs);
		items('sessions', log.sessions);
		items('records', log.records);
		items('competitions', log.competitions);
		items('comments', log.comments);
		// Built-in exercises ship with the app.
		items(
			'custom_exercises',
			log.exercises.filter((e) => e.custom)
		);
	}
	return cells;
}

export function changes(before: Snapshot, after: Snapshot): Change[] {
	const list: Change[] = [];
	for (const [key, cell] of after) {
		if (before.get(key)?.value !== cell.value) list.push({ ...cell, removed: false });
	}
	for (const [key, cell] of before) {
		if (!after.has(key)) list.push({ ...cell, removed: true });
	}
	return list;
}

/** What the database lets this side write. The policies enforce it; this avoids doomed requests. */
export function writable(
	role: Role,
	change: Cell & { removed?: boolean },
	accountId?: string
): boolean {
	if (change.table === 'custom_exercises') return true;
	// Each side writes its own comments. A coach removes only the ones they wrote, the athlete any.
	if (change.table === 'comments') {
		if (role === 'athlete' && change.removed) return true;
		const { author, authorId } = JSON.parse(change.value) as {
			author?: unknown;
			authorId?: string;
		};
		return author === role && (!change.removed || authorId === accountId);
	}
	if (change.table === 'programs') return role === 'coach';
	if (change.table === 'athletes') return COACH_COLUMNS.includes(change.id) === (role === 'coach');
	return role === 'athlete';
}

/** A row that does not parse is left out, and so is neither shown nor deleted. */
export function buildLog(athlete: AthleteRow, rows: ItemRows, builtIn: ExerciseDef[]): Db {
	const valid = <T>(
		list: unknown[] = [],
		schema: { safeParse(x: unknown): { success: boolean; data?: T } }
	) =>
		list.flatMap((row) => {
			const result = schema.safeParse(row);
			return result.success ? [result.data as T] : [];
		});
	return {
		version: 1,
		athlete: athleteSchema.parse({
			...(athlete.profile as object),
			trainingMax: athlete.training_max
		}),
		settings: settingsSchema.parse(athlete.settings),
		velocityTracking: athlete.velocity_tracking ?? false,
		exercises: [
			...builtIn.map((e) => ({ ...e })),
			...valid(rows.custom_exercises, exerciseDefSchema)
		],
		programs: valid(rows.programs, programSchema),
		sessions: valid(rows.sessions, sessionSchema),
		records: valid(rows.records, recordSchema),
		competitions: valid(rows.competitions, competitionSchema),
		comments: valid(rows.comments, commentSchema)
	};
}

/** The rows of an athlete that are saved but did not parse, so are left out of their log. */
export type Hidden = { athleteId: string; name: string; counts: Partial<Record<Table, number>> };

function hiddenCounts(rows: ItemRows, log: Db, builtIn: number) {
	const shown = (table: Table) =>
		table === 'custom_exercises' ? log.exercises.length - builtIn : log[table].length;
	return Object.fromEntries(
		TABLES.flatMap((table) => {
			const n = (rows[table]?.length ?? 0) - shown(table);
			return n ? [[table, n]] : [];
		})
	) as Hidden['counts'];
}

const NOUNS: Record<Table, string> = {
	programs: 'program',
	sessions: 'workout',
	records: 'record',
	competitions: 'meet',
	custom_exercises: 'custom exercise',
	comments: 'comment'
};

/** Such as "2 workouts and 1 record". */
export function describeHidden(counts: Hidden['counts']) {
	const parts = TABLES.flatMap((table) => {
		const n = counts[table];
		return n ? [`${n} ${NOUNS[table]}${n === 1 ? '' : 's'}`] : [];
	});
	const last = parts.pop();
	return parts.length ? `${parts.join(', ')} and ${last}` : (last ?? '');
}

export const byName = (a: { log: Db }, b: { log: Db }) =>
	a.log.athlete.name.localeCompare(b.log.athlete.name);

/**
 * One log per athlete row. An athlete whose own row does not parse is left out and named, so
 * that it does not stop the others from loading.
 */
export function buildAthletes(
	athletes: AthleteRow[],
	rows: (athleteId: string) => ItemRows,
	builtIn: ExerciseDef[]
) {
	const read: { id: string; log: Db }[] = [];
	const unreadable: string[] = [];
	const hidden: Hidden[] = [];
	for (const athlete of athletes) {
		try {
			const items = rows(athlete.id);
			const log = buildLog(athlete, items, builtIn);
			read.push({ id: athlete.id, log });
			const counts = hiddenCounts(items, log, builtIn.length);
			if (Object.keys(counts).length) {
				hidden.push({ athleteId: athlete.id, name: log.athlete.name, counts });
			}
		} catch (error) {
			// Only bad data is the athlete's own problem; anything else is ours and must surface.
			if (!(error instanceof ZodError)) throw error;
			const { name } = (athlete.profile ?? {}) as { name?: unknown };
			unreadable.push(typeof name === 'string' && name ? name : 'An athlete');
		}
	}
	read.sort(byName);
	return { athletes: read, unreadable, hidden };
}
