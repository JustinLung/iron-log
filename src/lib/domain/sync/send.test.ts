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

/** A database holding one value per athlete, numbering its writes. */
function database(rows: Record<string, string | null>, fail?: (c: Change) => string | undefined) {
	let next = 1;
	const revisions: Record<string, number> = {};
	const revision = (id: string) => (rows[id] == null ? null : (revisions[id] ??= next++));
	const write = (id: string, value: string) => {
		rows[id] = value;
		revisions[id] = next++;
	};
	const remote: Remote = {
		read: async (c) => ({ value: rows[c.athleteId] ?? null, revision: revision(c.athleteId) }),
		send: async (c, at) => {
			const code = fail?.(c);
			if (code !== undefined) throw { code };
			if (at !== undefined && at !== revision(c.athleteId)) return false;
			write(c.athleteId, c.value);
			return true;
		}
	};
	return { rows, remote, write };
}

const ids = (list: Change[]) => list.map((c) => c.athleteId);
const sentIds = (list: { change: Change }[]) => ids(list.map((s) => s.change));

test('a change is sent when the database still holds what it was made from', async () => {
	// Key order differs, as it does coming back from the database.
	const { rows, remote } = database({ a: '{"deadlift":1,"bench":1,"squat":100}' });
	const result = await sendAll([change('a', max(100))], remote, new Map());
	assert.deepEqual(sentIds(result.sent), ['a']);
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
	assert.deepEqual(sentIds(result.sent), ['c']);
	assert.equal(rows.a, max(150));
});

test('a new row, the same edit and an unchecked change all go through', async () => {
	const { remote } = database({ b: max(200), c: max(5) });
	const list = [change('a', null), change('b', max(100)), change('c', undefined)];
	const result = await sendAll(list, remote, new Map());
	assert.deepEqual(sentIds(result.sent), ['a', 'b', 'c']);
});

test('a write whose answer was lost is not taken for someone else', async () => {
	const attempted = new Map<string, Change>();
	const rows: Record<string, string> = { a: max(100) };
	const lost: Remote = {
		read: async () => ({ value: rows.a, revision: 1 }),
		send: async (c) => {
			rows.a = c.value;
			throw new TypeError('Failed to fetch');
		}
	};
	const first = await sendAll([change('a', max(100))], lost, attempted);
	assert.ok(first.waiting);
	const { remote } = database(rows);
	const second = await sendAll([change('a', max(100), max(210))], remote, attempted);
	assert.deepEqual(sentIds(second.sent), ['a']);
});

test('refusals do not stop the rest, no answer does', async () => {
	const refusing = database({}, (c) => (c.athleteId === 'a' ? '42501' : undefined));
	const list = [change('a', undefined), change('b', undefined)];
	const refused = await sendAll(list, refusing.remote, new Map());
	assert.deepEqual([ids(refused.refused), sentIds(refused.sent)], [['a'], ['b']]);

	const silent = database({}, () => '');
	const none = await sendAll(list, silent.remote, new Map());
	assert.deepEqual([none.waiting, none.sent.length, none.refused.length], [true, 0, 0]);
});

test('an edit landing between the check and the write is not written over', async () => {
	const { rows, remote, write } = database({ a: max(100) });
	let once = true;
	const racing: Remote = {
		read: async (c) => {
			const current = await remote.read(c);
			if (once) write('a', max(150));
			once = false;
			return current;
		},
		send: remote.send
	};
	const result = await sendAll([change('a', max(100))], racing, new Map());
	assert.deepEqual(
		result.conflicts.map((c) => c.theirs),
		[max(150)]
	);
	assert.equal(rows.a, max(150));
});

test('edits to different maxes are merged and sent', async () => {
	const theirs = JSON.stringify({ squat: 100, bench: 80, deadlift: 1 });
	const { rows, remote } = database({ a: theirs });
	const result = await sendAll([change('a', max(100))], remote, new Map());
	assert.equal(result.conflicts.length, 0);
	assert.deepEqual(JSON.parse(rows.a!), { squat: 200, bench: 80, deadlift: 1 });
	assert.equal(result.sent[0].written.value, rows.a);
});

test('a row that turns a write away without moving is a refusal', async () => {
	const remote: Remote = {
		read: async () => ({ value: max(100), revision: 1 }),
		send: async () => false
	};
	const result = await sendAll([change('a', max(100))], remote, new Map());
	assert.deepEqual(ids(result.refused), ['a']);
});
