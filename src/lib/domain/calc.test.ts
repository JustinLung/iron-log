import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	velocityLoss,
	velocityNotes,
	bodyweightTrend,
	deloadWeeks,
	dots,
	e1rm,
	wilks,
	roundTo,
	consistency,
	setArchived,
	e1rmSeries
} from './calc.ts';
import type { Session } from './types.ts';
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

test('body weight compares the latest check-in with one at least four weeks older', () => {
	const at = (date: string, bodyweight?: number) => ({ date, bodyweight }) as Session;
	const sessions = [
		at('2026-12-20', 83),
		at('2026-11-02', 81),
		at('2026-11-22', 82),
		at('2026-12-01', 90),
		at('2026-12-24'),
		at('2027-01-02', 99)
	];
	assert.deepEqual(bodyweightTrend(sessions, '2026-12-26'), {
		latest: { date: '2026-12-20', value: 83 },
		previous: { date: '2026-11-22', value: 82 }
	});
	assert.deepEqual(bodyweightTrend([], '2026-12-26'), { latest: undefined, previous: undefined });
});

test('velocity loss and target notes come from the entered velocities', () => {
	assert.equal(velocityLoss({ velocity: 0.6, lastVelocity: 0.48 }), 20);
	assert.equal(velocityLoss({ velocity: 0.6 }), null);
	assert.equal(velocityLoss({ velocity: 0.4, lastVelocity: 0.5 }), null);
	assert.deepEqual(velocityNotes({ velocity: 0.5, targetVelocity: 0.45 }), [
		'0.05 m/s faster than target'
	]);
	assert.deepEqual(velocityNotes({ velocity: 0.43, targetVelocity: 0.45 }), []);
	assert.deepEqual(velocityNotes({ velocity: 0.4, lastVelocity: 0.5 }), [
		'Last rep is faster than the best rep'
	]);
});

test('archiving a program keeps what was already missed and drops the rest', () => {
	const db = createSeed('2026-12-25');
	db.sessions = [];
	db.programs = db.programs.filter((p) => !p.archived);
	const from = '2000-01-01';
	const missed = (asOf: string) => consistency(db, from, asOf).missed;
	const before = missed('2026-12-25');
	const later = missed('2027-03-01');
	assert.ok(before > 0 && later > before);

	for (const program of db.programs) setArchived(program, true, '2026-12-25');
	assert.equal(missed('2027-03-01'), before);
	for (const program of db.programs) setArchived(program, false, '2027-03-01');
	assert.equal(missed('2027-03-01'), later);
});

// The records page keys its rows by date, so a repeated date crashes it.
test('two sessions on one day give a single estimated 1RM, the best', () => {
	const session = (weight: number) =>
		({
			date: '2026-12-26',
			status: 'completed',
			exercises: [{ exerciseId: 'comp-deadlift', sets: [{ status: 'done', weight, reps: 1 }] }]
		}) as unknown as Session;
	for (const weights of [
		[200, 210],
		[210, 200]
	]) {
		assert.deepEqual(e1rmSeries(weights.map(session), 'deadlift'), [
			{ date: '2026-12-26', value: 210 }
		]);
	}
});
