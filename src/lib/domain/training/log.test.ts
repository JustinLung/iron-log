import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	addExercise,
	removeExercise,
	swapExercise,
	swappedOut,
	currentWeek,
	weekProgress,
	fillPlanned,
	finishSession,
	isSkipped,
	lastTime,
	prescribe,
	sameProtocol,
	settle,
	toggleSkipped
} from './log.ts';
import { exerciseLibrary } from '../../data/exercises.ts';
import { sessionSchema } from '../types.ts';
import type { Athlete, Day, LoggedSet, Session } from '../types.ts';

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
	Object.assign(exercises[0].sets[0], { weight: 100, reps: 3, rpe: 8, status: 'done' });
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

test('a set is done once weight, reps and RPE are all filled in', () => {
	const [set] = prescribe(day('comp-squat', 100, null), exerciseLibrary, athlete, {
		roundTo: 2.5
	})[0].sets;
	// What was prescribed does not count as filled in.
	set.rpe = 8;
	settle(set, 8);
	assert.equal(set.status, 'pending');
	set.reps = 3;
	settle(set, 3);
	assert.equal(set.status, 'pending');
	set.weight = 0;
	settle(set, 0);
	assert.equal(set.status, 'done');
	set.rpe = null;
	settle(set, null);
	assert.equal(set.status, 'pending');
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

test('the current week follows the date, not what has been trained', () => {
	const week = (id: string) => ({ id, days: [] });
	// Starts on a Monday and runs across the March clock change.
	const block = { startDate: '2026-03-23', weeks: [week('a'), week('b'), week('c')] };
	assert.equal(currentWeek(block, '2026-03-22'), -1);
	assert.equal(currentWeek(block, '2026-03-23'), 0);
	assert.equal(currentWeek(block, '2026-03-29'), 0);
	assert.equal(currentWeek(block, '2026-03-30'), 1);
	assert.equal(currentWeek(block, '2026-04-12'), 2);
	assert.equal(currentWeek(block, '2026-04-13'), -1);
});

test('finishing skips what is left and records how long it took', () => {
	const session = { ...logged('a', '2026-01-01', 'in_progress'), startedAt: 1000 };
	Object.assign(session.exercises[0].sets[0], { rpe: null, status: 'pending' });
	finishSession(session, 1000 + 45 * 60000);
	assert.equal(session.exercises[0].sets[0].status, 'skipped');
	assert.deepEqual([session.status, session.durationMin], ['completed', 45]);
});

test('a day counts for its week once no planned set is left to do, finished or not', () => {
	const planned = day('comp-squat', 100, null);
	planned.exercises.push({ ...planned.exercises[0], id: 'other' });
	const week = { id: 'week', days: [planned] };
	const session: Session = {
		...logged(planned.id, '2026-03-23', 'in_progress'),
		exercises: prescribe(planned, exerciseLibrary, athlete, { roundTo: 2.5 })
	};
	const [first, second] = session.exercises.map((e) => e.sets[0]);
	const done = () => weekProgress([session], week).done;

	first.status = 'done';
	assert.equal(done(), 0);
	second.status = 'skipped';
	assert.equal(done(), 1);
	// Skipping everything is only a finished day once the workout is finished.
	first.status = 'skipped';
	assert.equal(done(), 0);
	session.status = 'completed';
	assert.equal(done(), 1);
});

test('a session loads with or without a check-in', () => {
	const session = logged('a', '2026-01-01');
	assert.ok(sessionSchema.safeParse(session).success);
	const checked = { ...session, feeling: { sleep: 'good' }, bodyweight: 82.4 };
	assert.deepEqual(sessionSchema.parse(checked).feeling, { sleep: 'good' });
	assert.equal(sessionSchema.parse(checked).bodyweight, 82.4);
});

test('finishing keeps a set that was filled in', () => {
	const session = logged('a', '2026-01-01', 'in_progress');
	const [set] = session.exercises[0].sets;
	set.status = 'pending';
	finishSession(session, 0);
	assert.equal(set.status, 'done');
});

test('skipping an exercise leaves its done sets alone, and so does unskipping', () => {
	const [done] = logged('a', '2026-01-01').exercises[0].sets;
	const sets = [done, { ...done, id: 'next', rpe: null, status: 'pending' as const }];
	const statuses = () => sets.map((s) => s.status);
	toggleSkipped(sets);
	assert.deepEqual(statuses(), ['done', 'skipped']);
	assert.equal(isSkipped(sets), true);
	toggleSkipped(sets);
	assert.deepEqual(statuses(), ['done', 'pending']);
	assert.equal(isSkipped(sets), false);
});

test('filling from the plan leaves typed values, RPE and AMRAP reps alone', () => {
	const planned = toSet({});
	fillPlanned(planned);
	assert.deepEqual([planned.weight, planned.reps, planned.rpe], [100, 5, null]);

	const typed = toSet({ weight: 90 });
	fillPlanned(typed);
	assert.equal(typed.weight, 90);

	const suggested = toSet({ targetWeight: null, type: 'amrap' });
	fillPlanned(suggested, 80);
	assert.deepEqual([suggested.weight, suggested.reps], [80, null]);
});

function toSet(change: Partial<LoggedSet>): LoggedSet {
	return {
		id: 'x',
		type: 'working',
		targetReps: 5,
		targetWeight: 100,
		targetRpe: 8,
		weight: null,
		reps: null,
		rpe: null,
		status: 'pending',
		...change
	};
}

const workout = (): Session =>
	sessionSchema.parse({
		id: 's',
		dayId: 'day',
		name: 'Day',
		week: 'Week 1',
		date: '2026-12-28',
		status: 'in_progress',
		startedAt: 0,
		durationMin: 0,
		notes: '',
		exercises: prescribe(
			{
				...day('comp-squat', 100, null),
				exercises: [
					{
						...day('comp-squat', 100, null).exercises[0],
						sets: [
							{ id: 'set', type: 'working', sets: 3, reps: 3, weight: 100, percent: null, rpe: 8 }
						]
					}
				]
			},
			exerciseLibrary,
			athlete,
			{ roundTo: 2.5, unit: 'kg' }
		)
	});

const ids = () => {
	let n = 0;
	return () => `new-${n++}`;
};

test('a swap keeps what was done and moves only the sets still to do', () => {
	const session = workout();
	const [squat] = session.exercises;
	Object.assign(squat.sets[0], { weight: 100, reps: 3, rpe: 8, status: 'done' });
	const id = swapExercise(session, squat, 'comp-bench', ids());

	const bench = session.exercises[1];
	assert.equal(bench.id, id);
	assert.equal(bench.replaces, squat.id);
	assert.equal(bench.sets.length, 2);
	assert.equal(bench.sets[0].targetReps, 3);
	assert.equal(bench.sets[0].targetRpe, 8);
	// The squat's weight says nothing about a bench press.
	assert.equal(bench.sets[0].targetWeight, null);
	assert.deepEqual(
		squat.sets.map((s) => [s.status, swappedOut(s)]),
		[
			['done', false],
			['skipped', true],
			['skipped', true]
		]
	);
	assert.doesNotThrow(() => sessionSchema.parse(session));
});

test('taking a swap back restores the sets still to do', () => {
	const session = workout();
	const newId = ids();
	swapExercise(session, session.exercises[0], 'comp-bench', newId);
	removeExercise(session, session.exercises[1]);
	assert.equal(session.exercises.length, 1);
	assert.ok(session.exercises[0].sets.every((s) => s.status === 'pending' && !s.swapped));
});

test('in a finished workout, removing a replacement leaves the sets skipped', () => {
	const session = workout();
	swapExercise(session, session.exercises[0], 'comp-bench', ids());
	finishSession(session, 1000);
	removeExercise(session, session.exercises[1]);
	assert.ok(session.exercises[0].sets.every((s) => s.status === 'skipped' && !s.swapped));
});

test('swapping an untouched replacement changes it, and swapping back undoes it', () => {
	const session = workout();
	const newId = ids();
	swapExercise(session, session.exercises[0], 'comp-bench', newId);
	swapExercise(session, session.exercises[1], 'comp-deadlift', newId);
	assert.deepEqual(
		session.exercises.map((e) => e.exerciseId),
		['comp-squat', 'comp-deadlift']
	);
	swapExercise(session, session.exercises[1], 'comp-squat', newId);
	assert.equal(session.exercises.length, 1);
	assert.ok(session.exercises[0].sets.every((s) => s.status === 'pending'));
});

test('an added exercise has one set with nothing planned', () => {
	const session = workout();
	addExercise(session, 'comp-bench', ids());
	const added = session.exercises[1];
	assert.equal(added.added, true);
	assert.equal(added.sets.length, 1);
	fillPlanned(added.sets[0], 60);
	assert.equal(added.sets[0].reps, null);
	assert.doesNotThrow(() => sessionSchema.parse(session));
});
