import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectedClass } from './weight-classes.ts';

test('reads other spellings of an IPF class', () => {
	assert.equal(selectedClass('63', 'female'), '63 kg');
	assert.equal(selectedClass('-83kg', 'male'), '83 kg');
	assert.equal(selectedClass('+120', 'male'), '120+ kg');
	assert.equal(selectedClass('84+ KG', 'female'), '84+ kg');
});

test('clears a class of the other category', () => {
	assert.equal(selectedClass('83 kg', 'female'), '');
});

test('keeps a class that is not an IPF one', () => {
	assert.equal(selectedClass('82.5 kg', 'male'), '82.5 kg');
	assert.equal(selectedClass('72', 'female'), '72');
	assert.equal(selectedClass('', 'female'), '');
});
