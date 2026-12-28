import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCache, serializeCache } from './cache.ts';
import { snapshot } from './sync.ts';
import { createSeed } from '../../data/seed.ts';
import { exerciseLibrary } from '../../data/exercises.ts';

const account = { id: 'u1', name: 'Sam', role: 'athlete' as const };

test('what was read comes back the same from the device', () => {
	const athletes = [{ id: 'a1', log: createSeed('2026-12-26') }];
	const read = parseCache(serializeCache(account, snapshot(athletes)), exerciseLibrary)!;
	assert.deepEqual(read.account, account);
	// Compared as values: reading through the schemas reorders keys.
	assert.deepEqual(read.athletes, athletes);
});

test('a missing or damaged copy is no copy', () => {
	for (const raw of [null, '', '{', '{"account":{}}', serializeCache(account, new Map())]) {
		assert.equal(parseCache(raw, exerciseLibrary), null);
	}
});

test('the warning about hidden rows is kept with the copy', () => {
	const athletes = [{ id: 'a1', log: createSeed('2026-12-26') }];
	const hidden = [{ athleteId: 'a1', name: 'Sam', counts: { sessions: 1 } }];
	const raw = serializeCache(account, snapshot(athletes), hidden);
	assert.deepEqual(parseCache(raw, exerciseLibrary)!.hidden, hidden);
});
