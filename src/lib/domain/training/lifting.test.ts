import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	PLATES,
	platesPerSide,
	suggestAttempts,
	suggestTrainingMax,
	warmupSets
} from './lifting.ts';
import { toUnit } from '../units.ts';

test('plates add up, and a weight they cannot make is reported short', () => {
	assert.deepEqual(platesPerSide(142.5, 20, PLATES.kg), {
		plates: [25, 25, 10, 1.25],
		loaded: 142.5
	});
	assert.deepEqual(platesPerSide(101, 20, PLATES.kg), { plates: [25, 15], loaded: 100 });
	assert.deepEqual(platesPerSide(225, 45, PLATES.lb), { plates: [45, 45], loaded: 225 });
	assert.deepEqual(platesPerSide(10, 20, PLATES.kg), { plates: [], loaded: 20 });
});

test('warm-ups rise from the bar and stop short of the working weight', () => {
	assert.deepEqual(
		warmupSets(100, 20, 2.5).map((s) => s.weight),
		[20, 40, 55, 70, 80, 90]
	);
	assert.deepEqual(
		warmupSets(30, 20, 2.5).map((s) => s.weight),
		[20, 25, 27.5]
	);
	assert.deepEqual(warmupSets(20, 20, 2.5), []);
});

test('a training max is rounded down to the plates in use', () => {
	assert.equal(suggestTrainingMax(201, 95, { roundTo: 2.5 }), 190);
	assert.equal(suggestTrainingMax(200, 100, { roundTo: 2.5 }), 200);
	assert.equal(toUnit(suggestTrainingMax(200, 100, { roundTo: 5, unit: 'lb' })!, 'lb'), 440);
	assert.equal(suggestTrainingMax(0, 95, { roundTo: 2.5 }), null);
});

test('attempts climb by at least 2.5 kg', () => {
	assert.deepEqual(suggestAttempts(200), [182.5, 192.5, 202.5]);
	assert.deepEqual(suggestAttempts(20), [17.5, 20, 22.5]);
	assert.equal(suggestAttempts(0), null);
});
