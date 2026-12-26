import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatWeight, fromUnit, keep, roundWeight, toUnit, unitMessage, kgNote } from './units.ts';

test('every weight typed in pounds reads back as typed', () => {
	for (let tenths = 0; tenths <= 22000; tenths++) {
		const lb = tenths / 10;
		assert.equal(toUnit(fromUnit(lb, 'lb'), 'lb'), lb);
	}
});

test('kg is left alone, and an untouched pound field keeps the exact weight', () => {
	assert.equal(toUnit(102.5, 'kg'), 102.5);
	assert.equal(keep(toUnit(100, 'lb'), 100, 'lb'), 100);
	assert.equal(keep(225, 100, 'lb'), fromUnit(225, 'lb'));
	assert.equal(formatWeight(100, 'lb'), '220.5 lb');
});

test('rounding steps are in the unit of the plates', () => {
	assert.equal(toUnit(roundWeight(100, { roundTo: 5, unit: 'lb' }), 'lb'), 220);
	assert.equal(roundWeight(101, { roundTo: 2.5 }), 100);
});

test('limits in form messages are given in the unit being typed', () => {
	assert.equal(unitMessage('Enter 30 to 250 kg', 'lb'), 'Enter 67 to 551 lb');
	assert.equal(unitMessage('Enter 30 to 250 kg', 'kg'), 'Enter 30 to 250 kg');
	assert.equal(unitMessage(undefined, 'lb'), undefined);
});

test('a meet weight that cannot be loaded is pointed out', () => {
	assert.equal(kgNote(142.5), '142.5 kg');
	assert.equal(kgNote(142.882), '142.9 kg, not a 2.5 kg step');
});
