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
	e1rmSeries,
	blockStatus,
	moveProgram,
	suggestLoad,
	estimate1rm,
	loggedRecords
} from './calc.ts';
import type { Session } from '../types.ts';
import { createSeed } from '../../data/seed.ts';
import { exerciseLibrary } from '../../data/exercises.ts';
import { searchExercises } from './search.ts';
import { addDays, weekStart } from '../date.ts';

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

test('a block is planned, active or completed by its dates', () => {
	const block = { startDate: '2026-12-07', weeks: [{ id: 'a', days: [] }] };
	assert.equal(blockStatus(block, '2026-12-06'), 'planned');
	assert.equal(blockStatus(block, '2026-12-07'), 'active');
	assert.equal(blockStatus(block, '2026-12-13'), 'active');
	assert.equal(blockStatus(block, '2026-12-14'), 'completed');
});

test('moving a program moves its blocks by whole weeks, keeping the gaps', () => {
	const [program] = createSeed('2026-12-25').programs;
	const gaps = () =>
		program.blocks.map((b) => Date.parse(b.startDate) - Date.parse(program.blocks[0].startDate));
	const before = gaps();
	moveProgram(program, '2027-03-03');
	assert.equal(program.startDate, '2027-03-03');
	assert.equal(program.blocks.map((b) => b.startDate).sort()[0], '2027-03-01');
	assert.deepEqual(gaps(), before);
});

test('an RPE set gets a load from recent sets of the same exercise', () => {
	const session = (date: string, weight: number, reps: number, rpe: number) =>
		({
			id: date,
			date,
			status: 'completed',
			exercises: [{ exerciseId: 'comp-squat', sets: [{ status: 'done', weight, reps, rpe }] }]
		}) as unknown as Session;
	// 150 for 5 at RPE 8 is 7 reps to failure.
	const sessions = [session('2026-12-01', 150, 5, 8), session('2026-09-01', 300, 5, 8)];
	const target = { type: 'working', targetReps: 5, targetRpe: 8, targetWeight: null } as const;
	const at = { date: '2026-12-26', rounding: { roundTo: 2.5 } };
	assert.equal(suggestLoad(sessions, 'comp-squat', target, at), 150);
	assert.equal(
		suggestLoad(sessions, 'comp-squat', { ...target, targetReps: 1, targetRpe: 10 }, at),
		185
	);
	assert.equal(suggestLoad(sessions, 'comp-bench', target, at), null);
	assert.equal(suggestLoad(sessions, 'comp-squat', { ...target, type: 'warmup' }, at), null);
	assert.equal(suggestLoad(sessions, 'comp-squat', { ...target, targetWeight: 100 }, at), null);
});

test('the calendar keeps the misses of an archived program', async () => {
	const { calendarEntries } = await import('./calendar.ts');
	const db = createSeed('2026-12-25');
	db.sessions = [];
	db.programs = db.programs.filter((p) => !p.archived);
	const missed = () =>
		[...calendarEntries(db, '2026-12-25').values()].flat().filter((e) => e.status === 'missed');
	const before = missed().length;
	assert.ok(before > 0);
	for (const program of db.programs) setArchived(program, true, '2026-12-25');
	assert.equal(missed().length, before);
	assert.ok([...calendarEntries(db, '2026-12-25').keys()].every((date) => date < '2026-12-25'));
});

test('an estimate counts reps in reserve and ignores long sets', () => {
	const set = (reps: number, rpe: number | null) =>
		({ status: 'done', weight: 150, reps, rpe }) as Parameters<typeof estimate1rm>[0];
	assert.equal(estimate1rm(set(5, null)), 175);
	assert.equal(estimate1rm(set(5, 8)), 185);
	assert.equal(estimate1rm(set(1, 10)), 150);
	assert.equal(estimate1rm(set(15, null)), 0);
	assert.equal(estimate1rm(set(8, 5)), 0);
});

test('records are picked out of the logged sets on the day they are beaten', () => {
	const session = (date: string, ...sets: [number, number, string?][]) =>
		({
			date,
			status: 'completed',
			exercises: [
				{
					exerciseId: 'comp-squat',
					sets: sets.map(([weight, reps, type = 'working']) => ({
						status: 'done',
						type,
						weight,
						reps
					}))
				}
			]
		}) as unknown as Session;
	const found = loggedRecords(
		[
			session('2026-01-01', [100, 5]),
			session('2026-01-08', [100, 5], [140, 1, 'warmup']),
			session('2026-01-15', [110, 3]),
			session('2026-01-15', [120, 1])
		],
		'squat'
	);
	assert.deepEqual(
		found.map((r) => [r.date, r.kind, r.weight, r.reps]),
		[
			['2026-01-01', 'gym', 100, 5],
			['2026-01-01', 'rep', 100, 5],
			['2026-01-01', 'volume', 100, 5],
			['2026-01-15', 'gym', 120, 1],
			['2026-01-15', 'rep', 110, 3]
		]
	);
	assert.equal(new Set(found.map((r) => r.id)).size, found.length);
});
