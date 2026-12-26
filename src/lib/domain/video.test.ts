import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VIDEO_BYTES, logVideoIds, videoProblem } from './video.ts';
import { dbSchema } from './types.ts';
import { createSeed } from '../data/seed.ts';

test('only videos within the bucket limits are accepted', () => {
	assert.equal(videoProblem({ type: 'video/quicktime', size: MAX_VIDEO_BYTES }), '');
	assert.match(videoProblem({ type: 'image/png', size: 10 }), /MP4/);
	assert.match(videoProblem({ type: 'video/mp4', size: 0 }), /empty/);
	assert.match(videoProblem({ type: 'video/mp4', size: MAX_VIDEO_BYTES + 1 }), /200 MB/);
});

test('a set keeps its video through a save and load', () => {
	const db = createSeed('2026-01-01');
	assert.deepEqual(logVideoIds(db), []);
	db.sessions[0].exercises[0].sets[0].video = { id: 'v1', name: 'a.mp4', size: 1, addedAt: 0 };
	assert.deepEqual(logVideoIds(dbSchema.parse(JSON.parse(JSON.stringify(db)))), ['v1']);
});
