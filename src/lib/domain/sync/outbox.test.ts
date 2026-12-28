import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	applyChanges,
	isRefusal,
	parseOutbox,
	serializeOutbox,
	updateOutbox,
	type Outbox
} from './outbox.ts';
import { changes, snapshot } from './sync.ts';
import { createSeed } from '../../data/seed.ts';

const athletes = () => [{ id: 'a1', log: createSeed('2026-01-01') }];

test('queued changes survive a reload and go on top of what is read', () => {
	const server = athletes();
	const before = snapshot(server);
	const device = structuredClone(server);
	const { log } = device[0];
	log.sessions[0].notes = 'Logged in the basement';
	log.velocityTracking = true;
	log.athlete.trainingMax.squat += 5;
	const [record] = log.records.splice(0, 1);

	const box = updateOutbox(new Map(), new Map(), changes(before, snapshot(device)));
	const read = parseOutbox(serializeOutbox(box));
	const fresh = structuredClone(server);
	assert.equal(applyChanges(fresh, read.values()).length, 4);
	assert.deepEqual(changes(snapshot(device), snapshot(fresh)), []);
	assert.ok(!fresh[0].log.records.some((r) => r.id === record.id));
});

test('a tab only removes or replaces what it queued itself', () => {
	const change = (id: string, value: string) =>
		({ athleteId: 'a1', table: 'sessions', id, value, removed: false }) as const;
	const [tabA, tabB]: Outbox[] = [new Map(), new Map()];
	let box = updateOutbox(new Map(), tabA, [change('one', '1')]);
	box = updateOutbox(box, tabB, [change('two', '2')]);
	assert.equal(box.size, 2);
	// Tab A has sent its change. Tab B's stays.
	box = updateOutbox(box, tabA, []);
	assert.deepEqual([...box.keys()], ['a1/sessions/two']);
	// A newer value from another tab is not replaced by an unchanged older one, or removed.
	box.set('a1/sessions/two', change('two', 'newer'));
	box = updateOutbox(box, tabB, [change('two', '2')]);
	assert.equal(box.get('a1/sessions/two')?.value, 'newer');
	box = updateOutbox(box, tabB, []);
	assert.equal(box.size, 1);
});

test('unreadable entries are dropped, and ones that cannot be applied are reported', () => {
	assert.equal(parseOutbox('not json').size, 0);
	assert.equal(parseOutbox('[{"table":"profiles"}]').size, 0);
	const bad = { athleteId: 'a1', table: 'sessions', id: 'x', value: '{}', removed: false } as const;
	const gone = { ...bad, athleteId: 'someone else' };
	assert.deepEqual(applyChanges(athletes(), [bad, gone]), []);
});

test('only an answer that will not change counts as a refusal', () => {
	for (const code of ['42501', '23514', '22P02']) assert.ok(isRefusal(code));
	for (const code of ['', undefined, 'PGRST301', '57014']) assert.ok(!isRefusal(code));
});
