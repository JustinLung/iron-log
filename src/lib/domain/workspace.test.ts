import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkspace } from './workspace.ts';
import { createSampleWorkspace, createSeed } from '../data/seed.ts';

test('a log saved before coaching becomes the first athlete, with nothing lost', () => {
	const db = createSeed('2026-01-01');
	const workspace = parseWorkspace(JSON.parse(JSON.stringify(db)), () => 'first');
	assert.equal(workspace.activeId, 'first');
	assert.deepEqual(workspace.athletes[0].log, db);
});

test('a saved workspace reads back, and a missing selection falls back', () => {
	const saved = createSampleWorkspace('2026-01-01');
	saved.activeId = 'gone';
	const workspace = parseWorkspace(JSON.parse(JSON.stringify(saved)), () => 'unused');
	assert.equal(workspace.athletes.length, 3);
	assert.equal(workspace.activeId, workspace.athletes[0].id);
});

test('sample athletes have separate logs with their own loads', () => {
	const [first, second] = createSampleWorkspace('2026-01-01').athletes;
	assert.notEqual(first.log.athlete.name, second.log.athlete.name);
	assert.ok(second.log.athlete.trainingMax.squat < first.log.athlete.trainingMax.squat);
	second.log.programs[0].name = 'Changed';
	assert.notEqual(first.log.programs[0].name, 'Changed');
});

test('unreadable data is rejected', () => {
	assert.throws(() => parseWorkspace({ version: 2, athletes: [] }, () => 'x'));
});
