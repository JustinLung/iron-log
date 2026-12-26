/** Sending queued changes, without writing over what was edited elsewhere in the meantime. */
import type { z } from 'zod';
import { merge, type Side } from './merge.ts';
import { isRefusal, schemas } from './outbox.ts';
import { changeKey, type Change } from './sync.ts';

const sorted = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(sorted)
		: value && typeof value === 'object'
			? Object.fromEntries(
					Object.entries(value)
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([k, v]) => [k, sorted(v)])
				)
			: value;

const schemaOf = (change: Change) =>
	(schemas as Record<string, z.ZodType>)[
		change.table === 'athletes' ? change.id : change.table
	] as z.ZodType;

/** The same content reads the same: the database reorders keys, and schemas fill in defaults. */
function canonical(change: Change, json: string | null) {
	if (json === null) return null;
	const data: unknown = JSON.parse(json);
	const parsed = schemaOf(change).safeParse(data);
	return JSON.stringify(sorted(parsed.success ? parsed.data : data));
}

/**
 * Whether sending would undo someone else's edit: the database holds neither what the change was
 * made from, nor the change itself, nor an earlier attempt of ours whose answer never arrived.
 */
export function isConflict(change: Change, current: string | null, attempted?: Change) {
	if (change.base === undefined) return false;
	const held = canonical(change, current);
	const ours = (c: Change) => canonical(c, c.removed ? null : c.value);
	return (
		held !== canonical(change, change.base) &&
		held !== ours(change) &&
		!(attempted && held === ours(attempted))
	);
}

/**
 * The change with the other side's edit folded in, and whether both had edited the same thing, in
 * which case `prefer` won there. Null when there is nothing to fold together: one side removed or
 * created the item, or the result would not be valid.
 */
export function combine(change: Change, theirs: string | null, prefer: Side = 'mine') {
	if (change.removed || theirs === null || !change.base) return null;
	const read = (json: string) => JSON.parse(canonical(change, json)!) as unknown;
	const { value, clashed } = merge(read(change.base), read(change.value), read(theirs), prefer);
	const parsed = schemaOf(change).safeParse(value);
	return parsed.success ? { value: JSON.stringify(parsed.data), clashed } : null;
}

export type Conflict = { change: Change; theirs: string | null };

/**
 * What the database holds now. `revision` is null when there is no row, and absent when the
 * database does not number its writes.
 */
export type Current = { value: string | null; revision?: number | null };

export type Remote = {
	read: (change: Change) => Promise<Current>;
	/**
	 * Writes over `revision` only. False when the row is no longer at it, so nothing was written.
	 */
	send: (change: Change, revision?: number | null) => Promise<boolean>;
};

/** A change that reached the database, and what was written for it. */
export type Sent = { change: Change; written: Change };

/** How often one change is tried against a row that keeps moving. */
const ATTEMPTS = 3;

/** Sends one change, or says why it must be asked about. Undefined when it has to wait. */
async function sendOne(change: Change, remote: Remote, attempted: Map<string, Change>) {
	const key = changeKey(change);
	let missed: number | null | undefined;
	for (let i = 0; i < ATTEMPTS; i++) {
		let written = change;
		let revision: number | null | undefined;
		if (change.base !== undefined) {
			const current = await remote.read(change);
			revision = current.revision;
			// Turned away from a row that has not moved: it is not ours to write.
			if (i && revision === missed) throw Object.assign(new Error('Refused'), { code: '42501' });
			if (isConflict(change, current.value, attempted.get(key))) {
				const combined = combine(change, current.value);
				if (!combined || combined.clashed) return { conflict: { change, theirs: current.value } };
				written = { ...change, value: combined.value };
			}
		}
		const done = await remote.send(written, revision).catch((error) => {
			if (!(error as { code?: string }).code) attempted.set(key, written);
			throw error;
		});
		if (done) {
			attempted.delete(key);
			return { sent: { change, written } };
		}
		missed = revision;
	}
}

/**
 * Sends one at a time; one that fails does not hold back the others. Each write names the revision
 * it was checked against, so an edit landing in between is read and checked again rather than
 * written over. `attempted` carries the changes that got no answer over to the next call.
 */
export async function sendAll(list: Change[], remote: Remote, attempted: Map<string, Change>) {
	const sent: Sent[] = [];
	const refused: Change[] = [];
	const conflicts: Conflict[] = [];
	for (const change of list) {
		try {
			const result = await sendOne(change, remote, attempted);
			if (result?.sent) sent.push(result.sent);
			if (result?.conflict) conflicts.push(result.conflict);
		} catch (error) {
			const { code } = error as { code?: string };
			if (isRefusal(code)) refused.push(change);
			// No code means no answer, so the rest would not get through either.
			if (!code) break;
		}
	}
	// Whatever is in none of the three was not answered, or not reached.
	const waiting = sent.length + refused.length + conflicts.length < list.length;
	return { sent, refused, conflicts, waiting };
}
