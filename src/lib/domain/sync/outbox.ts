/** Changes the database has not taken yet, kept on the device so that closing the page is safe. */
import { z } from 'zod';
import { changeKey, COLUMNS, TABLES, type Change } from './sync.ts';
import {
	athleteSchema,
	commentSchema,
	competitionSchema,
	exerciseDefSchema,
	programSchema,
	recordSchema,
	sessionSchema,
	settingsSchema,
	type Db
} from '../types.ts';

const columnSchema = z.object({
	athleteId: z.string(),
	table: z.literal('athletes'),
	id: z.enum(COLUMNS),
	value: z.string(),
	removed: z.boolean(),
	base: z.string().nullable().optional()
});
const itemSchema = z.object({
	athleteId: z.string(),
	table: z.enum(TABLES),
	id: z.string(),
	value: z.string(),
	removed: z.boolean(),
	base: z.string().nullable().optional()
});
const changeSchema = z.union([columnSchema, itemSchema]);

export type Outbox = Map<string, Change>;

export const sameChange = (a: Change | undefined, b: Change | undefined) =>
	a?.value === b?.value && a?.removed === b?.removed && a?.base === b?.base;

/** Anything unreadable is left out rather than losing the rest. */
export function parseOutbox(raw: string | null): Outbox {
	let list: unknown;
	try {
		list = JSON.parse(raw ?? '[]');
	} catch {
		list = [];
	}
	const box: Outbox = new Map();
	for (const entry of Array.isArray(list) ? list : []) {
		const result = changeSchema.safeParse(entry);
		if (result.success) box.set(changeKey(result.data), result.data);
	}
	return box;
}

export const serializeOutbox = (box: Outbox) => JSON.stringify([...box.values()]);

/**
 * Brings the stored queue up to date with one tab. Tabs share the queue, so a tab only removes or
 * replaces what it put there itself. `mine` is what this tab last wrote, and is updated.
 */
export function updateOutbox(stored: Outbox, mine: Outbox, pending: Change[]): Outbox {
	const next = new Map(stored);
	const now: Outbox = new Map(pending.map((c) => [changeKey(c), c]));
	for (const [key, change] of mine) {
		if (now.has(key)) continue;
		if (sameChange(next.get(key), change)) next.delete(key);
		mine.delete(key);
	}
	for (const [key, change] of now) {
		if (sameChange(mine.get(key), change)) continue;
		next.set(key, change);
		mine.set(key, change);
	}
	return next;
}

/** What each table, and each column of `athletes`, holds. */
export const schemas = {
	programs: programSchema,
	sessions: sessionSchema,
	records: recordSchema,
	competitions: competitionSchema,
	custom_exercises: exerciseDefSchema,
	comments: commentSchema,
	profile: athleteSchema.omit({ trainingMax: true }),
	settings: settingsSchema,
	training_max: athleteSchema.shape.trainingMax,
	velocity_tracking: z.boolean()
};

function applyOne(log: Db, change: Change) {
	const data: unknown = JSON.parse(change.value);
	if (change.table === 'athletes') {
		if (change.id === 'settings') log.settings = schemas.settings.parse(data);
		else if (change.id === 'training_max')
			log.athlete.trainingMax = schemas.training_max.parse(data);
		else if (change.id === 'velocity_tracking')
			log.velocityTracking = schemas.velocity_tracking.parse(data);
		else {
			const { trainingMax } = log.athlete;
			log.athlete = athleteSchema.parse({ ...(data as object), trainingMax });
		}
		return;
	}
	const key = change.table === 'custom_exercises' ? 'exercises' : change.table;
	const list = log[key] as { id: string }[];
	const at = list.findIndex((item) => item.id === change.id);
	if (change.removed) {
		if (at >= 0) list.splice(at, 1);
		return;
	}
	const item = schemas[change.table].parse(data);
	if (at >= 0) list[at] = item;
	else list.push(item);
}

/**
 * Puts queued changes on top of logs just read. Returns those that were applied: one for an
 * athlete who is not there, or that no longer parses, stays queued and is left alone.
 */
export function applyChanges(athletes: { id: string; log: Db }[], list: Iterable<Change>) {
	const applied: Change[] = [];
	for (const change of list) {
		const log = athletes.find((a) => a.id === change.athleteId)?.log;
		if (!log) continue;
		try {
			applyOne(log, change);
			applied.push(change);
		} catch {
			// Kept in the queue rather than thrown away.
		}
	}
	return applied;
}

/**
 * Whether the database answered that it will not take a change, as opposed to not being reached.
 * Postgres: bad data (22), broken constraint (23), not permitted (42501) or a table that a
 * migration has not made yet (42P01, PGRST205).
 */
export const isRefusal = (code: string | undefined) =>
	/^(22|23|42501|42P01|PGRST205)/.test(code ?? '');
