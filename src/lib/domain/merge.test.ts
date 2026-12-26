import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, same } from './merge.ts';

const set = (id: string, weight: number | null, reps: number | null) => ({ id, weight, reps });
const session = (notes: string, sets: object[]) => ({ id: 's', notes, sets });

test('edits to different things are both kept', () => {
	const base = session('', [set('a', 100, 5), set('b', 100, 5)]);
	const mine = session('Heavy', [set('a', 105, 5), set('b', 100, 5)]);
	const theirs = session('', [set('a', 100, 4), set('b', 100, 5), set('c', 90, 8)]);
	assert.deepEqual(merge(base, mine, theirs), {
		value: session('Heavy', [set('a', 105, 4), set('b', 100, 5), set('c', 90, 8)]),
		clashed: false
	});
});

test('the same thing changed two ways clashes, and the chosen side wins only there', () => {
	const base = session('', [set('a', 100, 5)]);
	const mine = session('Mine', [set('a', 105, 5)]);
	const theirs = session('', [set('a', 110, 3)]);
	const keepMine = merge(base, mine, theirs, 'mine');
	assert.equal(keepMine.clashed, true);
	assert.deepEqual(keepMine.value, session('Mine', [set('a', 105, 3)]));
	assert.deepEqual(merge(base, mine, theirs, 'theirs').value, session('Mine', [set('a', 110, 3)]));
});

test('removing one entry keeps edits to the others; removing an edited one clashes', () => {
	const base = session('', [set('a', 100, 5), set('b', 100, 5)]);
	const removed = session('', [set('a', 100, 5)]);
	const edited = session('', [set('a', 120, 5), set('b', 100, 5)]);
	assert.deepEqual(merge(base, removed, edited).value, session('', [set('a', 120, 5)]));
	assert.equal(merge(base, removed, edited).clashed, false);
	const touched = session('', [set('a', 100, 5), set('b', 130, 5)]);
	assert.equal(merge(base, removed, touched).clashed, true);
});

test('fixed lists merge by place, and two different videos are not mixed', () => {
	const tries = (a: number, b: number) => ({ squat: [{ weight: a }, { weight: b }] });
	assert.deepEqual(merge(tries(1, 2), tries(3, 2), tries(1, 4)).value, tries(3, 4));
	const video = (id: string) => ({ id: 'a', video: { id, name: id } });
	const result = merge({ id: 'a' }, video('one'), video('two'));
	assert.equal(result.clashed, true);
	assert.deepEqual(result.value, video('one'));
});

test('key order does not count as a change', () => {
	assert.equal(same({ a: 1, b: [2] }, { b: [2], a: 1 }), true);
	assert.equal(same({ a: 1 }, { a: 1, b: undefined }), false);
});
