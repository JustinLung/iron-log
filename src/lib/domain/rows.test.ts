import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catchUp, howToRead, parseHeld, upsertRows, type ItemRow } from './rows.ts';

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

test('a table is read only as far as its version has moved', () => {
	const rows = [row('1', 1)];
	const seen = { revision: 5, removal: 3 };
	assert.equal(howToRead(undefined, seen, seen), 'all');
	assert.equal(howToRead(rows, seen, { ...seen }), 'none');
	assert.equal(howToRead(rows, seen, { ...seen, revision: 9 }), 'newer');
	// A row has gone, or the numbers went back, as after restoring a backup.
	assert.equal(howToRead(rows, seen, { revision: 9, removal: 8 }), 'list');
	assert.equal(howToRead(rows, seen, { ...seen, revision: 4 }), 'list');
	// A database without versions, or rows held from before it had them.
	assert.equal(howToRead(rows, seen, undefined), 'list');
	assert.equal(howToRead(rows, undefined, seen), 'list');
});

test('newer rows replace their old ones and are added to the rest', () => {
	const known = [row('1', 1), row('2', 2)];
	assert.equal(upsertRows(known, []), known);
	assert.deepEqual(upsertRows(known, [row('1', 3), row('3', 4)]), [
		row('1', 3),
		row('2', 2),
		row('3', 4)
	]);
});

test('a damaged copy is the same as none', () => {
	const held = {
		versions: { sessions: { revision: 1, removal: 0 } },
		rows: { sessions: [row('1', 1)] }
	};
	assert.deepEqual(parseHeld(JSON.stringify(held)), held);
	// The last is what was kept before rows were held by athlete.
	for (const raw of [null, '', '{', '{"rows":{}}', JSON.stringify([row('1', 1)])]) {
		assert.equal(parseHeld(raw), undefined);
	}
});
