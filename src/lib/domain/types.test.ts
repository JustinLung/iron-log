import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dbSchema, recordSchema, loggedSetSchema } from './types.ts';
import { createSeed } from '../data/seed.ts';

const record = (videoUrl: string) => ({
	id: 'r1',
	exerciseId: 'comp-squat',
	kind: 'gym',
	weight: 100,
	reps: 1,
	date: '2026-01-01',
	videoUrl
});

test('video links must be web addresses', () => {
	for (const ok of ['', 'https://youtu.be/abc', 'http://localhost:3000/v.mp4'])
		assert.equal(recordSchema.safeParse(record(ok)).success, true, ok);
	for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'file:///a'])
		assert.equal(recordSchema.safeParse(record(bad)).success, false, bad);
});

test('a bad link in saved data is dropped without losing the log', () => {
	const db = createSeed('2026-01-01');
	db.records.push({ ...record('javascript:alert(1)'), kind: 'gym' });
	assert.equal(dbSchema.parse(db).records.at(-1)!.videoUrl, '');
});

test('fields from a newer version survive being read', () => {
	const set = { id: 's', type: 'working', targetReps: 5, targetWeight: null, targetRpe: null };
	const logged = { ...set, weight: null, reps: null, rpe: null, status: 'pending', added: 1 };
	assert.equal((loggedSetSchema.parse(logged) as { added?: number }).added, 1);
});
