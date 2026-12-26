import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWeek, finishSession, lastTime, markDone, prescribe, sameProtocol } from './log.ts';
import { exerciseLibrary } from '../data/exercises.ts';
import { sessionSchema } from './types.ts';
import type { Athlete, Day, Session } from './types.ts';

const athlete: Athlete = {
	name: 'Test lifter',
	sex: 'male',
	weightClass: '83 kg',
	bodyweight: 82,
	trainingMax: { squat: 200, bench: 140, deadlift: 230 }
};

const day = (exerciseId: string, weight: number | null, percent: number | null): Day => ({
	id: 'day',
	name: 'Day',
	weekday: 0,
	durationMin: 60,
	exercises: [
		{
			id: 'ex',
			exerciseId,
			tempo: '',
			restSec: 150,
			notes: '',
			sets: [{ id: 'set', type: 'working', sets: 1, reps: 3, weight, percent, rpe: null }]
		}
	]
});

const target = (planned: Day) =>
	prescribe(planned, exerciseLibrary, athlete, { roundTo: 2.5 })[0].sets[0];

test('a percentage uses the training max of the lift, variations included', () => {
	assert.equal(target(day('comp-squat', null, 70)).targetWeight, 140);
	assert.equal(target(day('pause-squat', null, 70)).targetWeight, 140);
	// The percentage wins over a weight left over from before.
	assert.equal(target(day('pause-squat', 100, 70)).targetWeight, 140);
});

test('accessories keep their written weight', () => {
	const accessory = exerciseLibrary.find((e) => e.category === 'accessory')!;
	assert.equal(target(day(accessory.id, 60, 70)).targetWeight, 60);
});

const logged = (dayId: string, date: string, status: Session['status'] = 'completed'): Session => {
	const exercises = prescribe(day('comp-squat', 100, null), exerciseLibrary, athlete, {
		roundTo: 2.5
	});
	markDone(exercises[0].sets[0]);
	return {
		id: `s-${dayId}`,
		dayId,
		name: 'Day',
		week: 'Week 1',
		date,
		status,
		startedAt: null,
		durationMin: 0,
		notes: '',
		exercises
	};
};

test('a ticked set with nothing typed is logged as prescribed', () => {
	const [set] = logged('a', '2026-01-01').exercises[0].sets;
	assert.deepEqual([set.weight, set.reps, set.status], [100, 3, 'done']);
});

test('a set with no weight typed or prescribed cannot be ticked off', () => {
	const [set] = prescribe(day('comp-squat', null, null), exerciseLibrary, athlete, {
		roundTo: 2.5
	})[0].sets;
	markDone(set);
	assert.deepEqual([set.weight, set.reps, set.status], [null, null, 'pending']);
	set.weight = 0;
	markDone(set);
	assert.deepEqual([set.weight, set.reps, set.status], [0, 3, 'done']);
});

test('last time is the latest finished attempt before the day in view', () => {
	const sessions = [
		logged('a', '2026-01-01'),
		logged('b', '2026-01-08'),
		logged('c', '2026-01-15'),
		logged('d', '2026-01-09', 'in_progress')
	];
	assert.equal(lastTime(sessions, 'comp-squat', '2026-01-10', 'x')?.session.dayId, 'b');
	assert.equal(lastTime(sessions, 'comp-squat', '2026-01-08', 'b')?.session.dayId, 'a');
	assert.equal(lastTime(sessions, 'comp-bench', '2026-01-10', 'x'), undefined);
	assert.ok(sameProtocol(sessions[0].exercises[0].sets, sessions[1].exercises[0].sets));
});

test('the current week is the first with a day still to train', () => {
	const week = (id: string) => ({ id, days: [{ ...day('comp-squat', 100, null), id }] });
	const weeks = [week('a'), week('b')];
	assert.equal(currentWeek(weeks, [logged('a', '2026-01-01')]), 1);
	assert.equal(currentWeek(weeks, [logged('a', '2026-01-01'), logged('b', '2026-01-08')]), -1);
});

test('finishing skips what is left and records how long it took', () => {
	const session = { ...logged('a', '2026-01-01', 'in_progress'), startedAt: 1000 };
	session.exercises[0].sets[0].status = 'pending';
	finishSession(session, 1000 + 45 * 60000);
	assert.equal(session.exercises[0].sets[0].status, 'skipped');
	assert.deepEqual([session.status, session.durationMin], ['completed', 45]);
});

test('a session loads with or without a check-in', () => {
	const session = logged('a', '2026-01-01');
	assert.ok(sessionSchema.safeParse(session).success);
	const checked = { ...session, feeling: { sleep: 'good' }, bodyweight: 82.4 };
	assert.deepEqual(sessionSchema.parse(checked).feeling, { sleep: 'good' });
	assert.equal(sessionSchema.parse(checked).bodyweight, 82.4);
});
