/** Sending queued changes, without writing over what was edited elsewhere in the meantime. */
import type { z } from 'zod';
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

/** The same content reads the same: the database reorders keys, and schemas fill in defaults. */
function canonical(change: Change, json: string | null) {
	if (json === null) return null;
	const data: unknown = JSON.parse(json);
	const name = change.table === 'athletes' ? change.id : change.table;
	const parsed = (schemas as Record<string, z.ZodType>)[name].safeParse(data);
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

export type Conflict = { change: Change; theirs: string | null };

export type Remote = {
	/** What the database holds now, as JSON, or null for nothing. */
	read: (change: Change) => Promise<string | null>;
	send: (change: Change) => Promise<void>;
};

/**
 * Sends one at a time; one that fails does not hold back the others. The check and the write are
 * two requests, so an edit landing between them is still overwritten. `attempted` carries the
 * changes that got no answer over to the next call.
 */
export async function sendAll(list: Change[], remote: Remote, attempted: Map<string, Change>) {
	const sent: Change[] = [];
	const refused: Change[] = [];
	const conflicts: Conflict[] = [];
	for (const change of list) {
		const key = changeKey(change);
		try {
			if (change.base !== undefined) {
				const theirs = await remote.read(change);
				if (isConflict(change, theirs, attempted.get(key))) {
					conflicts.push({ change, theirs });
					continue;
				}
			}
			await remote.send(change).catch((error) => {
				if (!(error as { code?: string }).code) attempted.set(key, change);
				throw error;
			});
			attempted.delete(key);
			sent.push(change);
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
