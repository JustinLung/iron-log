import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bySet } from './records.ts';

const row = (kind: string, weight: number, reps = 1, exerciseId: string | undefined = 'sq') => ({
	kind,
	weight,
	reps,
	date: '2026-01-01',
	exerciseId
});

test('one set holding several records is one line', () => {
	const lines = bySet(
		[row('gym', 200), row('volume', 200), row('e1rm', 200), row('rep', 180, 3)],
		(kg) => kg
	);
	assert.deepEqual(
		lines.map((l) => l.records.map((r) => r.kind)),
		[['gym', 'volume', 'e1rm'], ['rep']]
	);
});

test('another exercise, or a row without one, keeps its own line', () => {
	const total = { kind: 'e1rm', weight: 600, reps: 1, date: '2026-01-01' };
	const rows = [row('gym', 200), row('gym', 200, 1, 'paused'), total, { ...total }];
	assert.equal(bySet(rows, (kg) => kg).length, 4);
});

test('weights that read the same are the same set', () => {
	assert.equal(bySet([row('gym', 102.058), row('volume', 102.0583)], Math.round).length, 1);
});
