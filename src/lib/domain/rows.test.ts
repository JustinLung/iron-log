import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catchUp, parseRows, type ItemRow } from './rows.ts';

const row = (id: string, revision: number): ItemRow => ({
	athlete_id: 'a',
	id,
	revision,
	data: { id, revision }
});
const listed = ({ athlete_id, id, revision }: ItemRow) => ({ athlete_id, id, revision });

test('only rows that are new or have moved on are downloaded', async () => {
	const known = [row('1', 1), row('2', 2), row('gone', 3)];
	const now = [row('1', 1), row('2', 5), row('new', 6)];
	let asked: string[] = [];
	const { rows, changed } = await catchUp(known, now.map(listed), async (stale) => {
		asked = stale.map((r) => r.id);
		return now.filter((r) => asked.includes(r.id));
	});
	assert.deepEqual(asked, ['2', 'new']);
	assert.deepEqual(rows, now);
	assert.equal(changed, true);
});

test('nothing new leaves the rows as they were', async () => {
	const known = [row('1', 1)];
	const { rows, changed } = await catchUp(known, known.map(listed), async () => []);
	assert.deepEqual(rows, known);
	assert.equal(changed, false);
});

test('a deleted row is a change, and one deleted during the read is skipped', async () => {
	const known = [row('1', 1), row('2', 2)];
	assert.equal((await catchUp(known, [listed(known[0])], async () => [])).changed, true);
	const { rows } = await catchUp([], [listed(known[0])], async () => []);
	assert.deepEqual(rows, []);
});

test('a damaged copy is the same as none', () => {
	assert.deepEqual(parseRows(JSON.stringify([row('1', 1)])), [row('1', 1)]);
	for (const raw of [null, '', '{', '[{"id":"1"}]']) assert.equal(parseRows(raw), undefined);
});
