import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSampleWorkspace } from '../../data/seed.ts';
import { exerciseLibrary } from '../../data/exercises.ts';
import { addTo, additions, describeAdditions, readLogs, missingComments } from './import.ts';
import type { Db } from '../types.ts';
import { emptyLog } from '../workspace.ts';

const workspace = createSampleWorkspace('2026-12-26');
const source = workspace.athletes[0].log;
const empty = () => emptyLog(source.athlete, exerciseLibrary);

test('an exported log and a browser workspace both read', () => {
	assert.equal(readLogs(JSON.stringify(source)).length, 1);
	assert.equal(readLogs(JSON.stringify(workspace)).length, workspace.athletes.length);
	assert.throws(() => readLogs('{"a": 1}'));
});

test('each side adds only what it may write, once, and without videos', () => {
	source.sessions[0].exercises[0].sets[0].video = { id: 'v', name: 'a.mp4', size: 1, addedAt: 0 };
	const target = empty();
	const found = additions(source, target, 'athlete');
	assert.equal(found.programs.length, 0);
	assert.equal(found.sessions.length, source.sessions.length);
	assert.equal(found.sessions[0].exercises[0].sets[0].video, undefined);
	assert.ok(source.sessions[0].exercises[0].sets[0].video, 'the source is left as it was');
	addTo(target, found);
	assert.equal(describeAdditions(additions(source, target, 'athlete')), '');
	const coach = additions(source, empty(), 'coach');
	assert.equal(coach.sessions.length, 0);
	assert.equal(coach.programs.length, source.programs.length);
});

test('what would be added is named', () => {
	const found = additions(source, empty(), 'athlete');
	found.records = [];
	assert.match(describeAdditions(found), /^\d+ workouts and \d+ meets?$/);
});

test('only your own comments on videos that come along are imported', () => {
	const comment = (id: string, author: string, videoId: string) => ({ id, author, videoId });
	const source = {
		comments: [
			comment('1', 'athlete', 'v'),
			comment('2', 'coach', 'v'),
			comment('3', 'athlete', 'lost')
		]
	} as unknown as Db;
	const target = { comments: [], sessions: [], records: [], exercises: [] } as unknown as Db;
	const found = missingComments(source, target, 'athlete', ['v']);
	assert.deepEqual(
		found.map((c) => c.id),
		['1']
	);
});

test('training blocks are counted, not the rows that hold them', () => {
	const found = additions(source, empty(), 'coach');
	const blocks = source.programs.flatMap((p) => p.blocks).length;
	assert.match(describeAdditions(found), new RegExp(`^${blocks} training blocks`));
});
