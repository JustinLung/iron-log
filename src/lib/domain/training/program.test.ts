import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyProgram, newBlock, newProgram } from './program.ts';
import type { Day } from '../types.ts';

const day: Day = {
	id: 'day',
	name: 'Squat',
	weekday: 0,
	durationMin: 60,
	exercises: [
		{
			id: 'exercise',
			exerciseId: 'comp-squat',
			tempo: '',
			restSec: 180,
			notes: '',
			sets: [{ id: 'set', type: 'working', sets: 3, reps: 5, weight: null, percent: null, rpe: 8 }]
		}
	]
};

test('a block starts on a Monday and has empty weeks', () => {
	const block = newBlock('Block 1', '2026-01-07', 3);
	assert.equal(block.startDate, '2026-01-05');
	assert.equal(block.weeks.length, 3);
	assert.deepEqual(block.weeks[0].days, []);
});

test('a copied program starts next week, with fresh ids all the way down', () => {
	const program = newProgram('Peak', '', '2026-01-05', 2);
	program.archived = true;
	program.blocks.push(newBlock('Block 2', '2026-01-19', 1));
	program.blocks[0].weeks[0].days.push(structuredClone(day));
	const copy = copyProgram(structuredClone(program), '2026-03-04');

	assert.equal(copy.name, 'Peak (copy)');
	assert.equal(copy.archived, false);
	assert.deepEqual(
		[copy.startDate, ...copy.blocks.map((b) => b.startDate)],
		['2026-03-09', '2026-03-09', '2026-03-23']
	);
	const ids = (p: typeof copy) =>
		p.blocks.flatMap((b) => [
			b.id,
			...b.weeks.flatMap((w) => [
				w.id,
				...w.days.flatMap((d) => [
					d.id,
					...d.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])
				])
			])
		]);
	const before = new Set([program.id, ...ids(program)]);
	assert.ok([copy.id, ...ids(copy)].every((id) => !before.has(id)));
});
