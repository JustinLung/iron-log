import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendAll, type Remote } from './send.ts';
import type { Change } from './sync.ts';

const max = (squat: number) => JSON.stringify({ squat, bench: 1, deadlift: 1 });
const change = (id: string, base: string | null | undefined, value = max(200)): Change => ({
	athleteId: id,
	table: 'athletes',
	id: 'training_max',
	value,
	removed: false,
	base
});

/** A database holding one value per athlete. */
function database(rows: Record<string, string | null>, fail?: (c: Change) => string | undefined) {
	const remote: Remote = {
		read: async (c) => rows[c.athleteId] ?? null,
		send: async (c) => {
			const code = fail?.(c);
			if (code !== undefined) throw { code };
			rows[c.athleteId] = c.value;
		}
	};
	return { rows, remote };
}

const ids = (list: Change[]) => list.map((c) => c.athleteId);

test('a change is sent when the database still holds what it was made from', async () => {
	// Key order differs, as it does coming back from the database.
	const { rows, remote } = database({ a: '{"deadlift":1,"bench":1,"squat":100}' });
	const result = await sendAll([change('a', max(100))], remote, new Map());
	assert.deepEqual(ids(result.sent), ['a']);
	assert.equal(rows.a, max(200));
});

test('an edit made elsewhere is reported instead of written over', async () => {
	const { rows, remote } = database({ a: max(150), b: null, c: max(100) });
	const list = [change('a', max(100)), change('b', max(100)), change('c', max(100))];
	const result = await sendAll(list, remote, new Map());
	assert.deepEqual(
		result.conflicts.map((c) => [c.change.athleteId, c.theirs]),
		[
			['a', max(150)],
			['b', null]
		]
	);
	assert.deepEqual(ids(result.sent), ['c']);
	assert.equal(rows.a, max(150));
});

test('a new row, the same edit and an unchecked change all go through', async () => {
	const { remote } = database({ b: max(200), c: max(5) });
	const list = [change('a', null), change('b', max(100)), change('c', undefined)];
	const result = await sendAll(list, remote, new Map());
	assert.deepEqual(ids(result.sent), ['a', 'b', 'c']);
});

test('a write whose answer was lost is not taken for someone else', async () => {
	const attempted = new Map<string, Change>();
	const rows: Record<string, string> = { a: max(100) };
	const lost: Remote = {
		read: async () => rows.a,
		send: async (c) => {
			rows.a = c.value;
			throw new TypeError('Failed to fetch');
		}
	};
	const first = await sendAll([change('a', max(100))], lost, attempted);
	assert.ok(first.waiting);
	const { remote } = database(rows);
	const second = await sendAll([change('a', max(100), max(210))], remote, attempted);
	assert.deepEqual(ids(second.sent), ['a']);
});

test('refusals do not stop the rest, no answer does', async () => {
	const refusing = database({}, (c) => (c.athleteId === 'a' ? '42501' : undefined));
	const list = [change('a', undefined), change('b', undefined)];
	const refused = await sendAll(list, refusing.remote, new Map());
	assert.deepEqual([ids(refused.refused), ids(refused.sent)], [['a'], ['b']]);

	const silent = database({}, () => '');
	const none = await sendAll(list, silent.remote, new Map());
	assert.deepEqual([none.waiting, none.sent.length, none.refused.length], [true, 0, 0]);
});
