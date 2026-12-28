import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holderOf, missingVideos, uploadFailure } from './uploads.ts';
import type { Db } from '../types.ts';

const video = { id: 'v', name: 'a.mp4', size: 1, addedAt: 0 };
const log = (set: object, record: object = {}, exercise: object = {}) =>
	({
		sessions: [{ id: 's', exercises: [{ sets: [{ id: 'x', ...set }] }] }],
		records: [{ id: 'r', ...record }],
		exercises: [{ id: 'e', custom: true, ...exercise }]
	}) as unknown as Db;

test('a video finds its set, record or exercise', () => {
	const held = log({});
	assert.ok(holderOf(held, { kind: 'set', sessionId: 's', setId: 'x' }));
	assert.ok(holderOf(held, { kind: 'record', recordId: 'r' }));
	assert.ok(holderOf(held, { kind: 'exercise', exerciseId: 'e' }));
	assert.equal(holderOf(held, { kind: 'set', sessionId: 's', setId: 'gone' }), undefined);
});

test('a failure is retried only when trying later can help', () => {
	for (const status of [undefined, 401, 423, 500]) assert.equal(uploadFailure(status), 'retry');
	assert.equal(uploadFailure(409), 'done');
	for (const status of [400, 403, 413]) assert.equal(typeof uploadFailure(status), 'object');
});

test('only videos the account lacks are imported, and only by who may upload them', () => {
	const source = log({ video }, { video }, { video });
	assert.equal(missingVideos(source, log({}), 'athlete').length, 3);
	assert.equal(missingVideos(source, log({ video }), 'athlete').length, 2);
	assert.deepEqual(
		missingVideos(source, log({}), 'coach').map((v) => v.target.kind),
		['exercise']
	);
});
