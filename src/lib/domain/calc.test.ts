import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deloadWeeks, dots, e1rm, wilks, roundTo } from './calc.ts';
import { createSeed } from '../data/seed.ts';
import { exerciseLibrary } from '../data/exercises.ts';
import { searchExercises } from './search.ts';
import { addDays, weekStart } from './date.ts';

test('Epley estimate', () => {
	assert.equal(e1rm(150, 5), 175);
	assert.equal(e1rm(200, 1), 200);
	assert.equal(e1rm(100, 0), 0);
});

test('DOTS and Wilks sit in the expected range for an 82.5 kg male', () => {
	assert.ok(Math.abs(dots(552.5, 82.5, 'male') - 372) < 3);
	assert.ok(Math.abs(wilks(552.5, 82.5, 'male') - 370) < 3);
});

test('plate rounding and week boundaries', () => {
	assert.equal(roundTo(143.6, 2.5), 142.5);
	assert.equal(weekStart('2026-12-27'), '2026-12-21');
	assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('deload weeks are the last week of each block in the sample program', () => {
	const db = createSeed('2026-12-25');
	const found = deloadWeeks(db.programs);
	const expected = db.programs
		.flatMap((p) => p.blocks)
		.map((b) => addDays(b.startDate, (b.weeks.length - 1) * 7));
	assert.deepEqual([...found].sort(), expected.sort());
});

test('exercise search needs every word, in any order', () => {
	const found = searchExercises(exerciseLibrary, 'squat  barbell pause');
	assert.deepEqual(
		found.map((e) => e.id),
		['pause-squat']
	);
});
