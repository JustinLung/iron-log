import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildAthletes,
	buildLog,
	changes,
	describeHidden,
	snapshot,
	writable,
	type ItemRows
} from './sync.ts';
import { createSeed } from '../data/seed.ts';
import { exerciseLibrary } from '../data/exercises.ts';

const athletes = () => [{ id: 'a1', log: createSeed('2026-01-01') }];

test('only what changed is sent, and each side sends only its own', () => {
	const before = snapshot(athletes());
	const after = athletes();
	const { log } = after[0];
	log.sessions[0].notes = 'Felt good';
	const [record] = log.records.splice(0, 1);
	log.athlete.trainingMax.squat += 5;
	log.velocityTracking = true;

	const list = changes(before, snapshot(after));
	assert.deepEqual(
		list.map((c) => [c.table, c.id, c.removed]),
		[
			['athletes', 'training_max', false],
			['athletes', 'velocity_tracking', false],
			['sessions', log.sessions[0].id, false],
			['records', record.id, true]
		]
	);
	assert.deepEqual(
		list.map((c) => writable('coach', c)),
		[true, true, false, false]
	);
	assert.deepEqual(
		list.map((c) => writable('athlete', c)),
		[false, false, true, true]
	);
});

test('a coach removes only their own comments, the athlete any', () => {
	const comment = (authorId: string | undefined, removed: boolean) => ({
		athleteId: 'a1',
		table: 'comments' as const,
		id: 'c',
		value: JSON.stringify({ author: 'coach', authorId }),
		removed
	});
	assert.equal(writable('coach', comment('me', true), 'me'), true);
	assert.equal(writable('coach', comment('other', true), 'me'), false);
	assert.equal(writable('coach', comment(undefined, true), 'me'), false);
	assert.equal(writable('athlete', comment('other', true), 'me'), true);
	// One queued before authors were recorded is still sent.
	assert.equal(writable('coach', comment(undefined, false), 'me'), true);
});

test('a log read back from its rows is the same, and a bad row is left out', () => {
	const [{ log }] = athletes();
	const rows: ItemRows = {
		programs: log.programs,
		sessions: [...log.sessions, { id: 'broken' }],
		records: log.records,
		competitions: log.competitions,
		custom_exercises: [],
		comments: []
	};
	const { trainingMax, ...profile } = log.athlete;
	log.velocityTracking = true;
	const row = {
		id: 'a1',
		profile,
		settings: log.settings,
		training_max: trainingMax,
		velocity_tracking: true
	};
	const read = buildLog(row, JSON.parse(JSON.stringify(rows)), exerciseLibrary);
	// The database does not keep key order, so values are compared rather than their text.
	assert.deepEqual(read, log);
});

test('an athlete with an invalid row is named and does not stop the others', () => {
	const rows = (): ItemRows => ({
		programs: [],
		sessions: [],
		records: [],
		competitions: [],
		custom_exercises: [],
		comments: []
	});
	const [{ log }] = athletes();
	const { trainingMax, ...profile } = log.athlete;
	const good = { id: 'a1', profile, settings: log.settings, training_max: trainingMax };
	const read = buildAthletes(
		[{ ...good, id: 'a2', profile: { name: 'Sam' } }, good, { ...good, id: 'a3', profile: null }],
		rows,
		exerciseLibrary
	);
	assert.deepEqual(
		read.athletes.map((a) => a.id),
		['a1']
	);
	assert.deepEqual(read.unreadable, ['Sam', 'An athlete']);
});

test('rows left out of a log are counted for the athlete they belong to', () => {
	const [{ log }] = athletes();
	const { trainingMax, ...profile } = log.athlete;
	const row = { id: 'a1', profile, settings: log.settings, training_max: trainingMax };
	const rows: ItemRows = {
		programs: log.programs,
		sessions: [...log.sessions, { id: 'broken' }, { id: 'also broken' }],
		records: [{ id: 'broken' }],
		competitions: log.competitions,
		custom_exercises: [{ id: 'broken' }],
		comments: []
	};
	const { hidden } = buildAthletes([row], () => rows, exerciseLibrary);
	assert.deepEqual(hidden, [
		{
			athleteId: 'a1',
			name: profile.name,
			counts: { sessions: 2, records: 1, custom_exercises: 1 }
		}
	]);
	assert.equal(describeHidden(hidden[0].counts), '2 workouts, 1 record and 1 custom exercise');
});
