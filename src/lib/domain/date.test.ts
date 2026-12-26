import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greeting } from './date.ts';

test('the greeting follows the local hour', () => {
	const at = (hour: number) => greeting(new Date(2026, 11, 26, hour));
	assert.deepEqual([4, 5, 11, 12, 17, 18, 0].map(at), [
		'Good evening',
		'Good morning',
		'Good morning',
		'Good afternoon',
		'Good afternoon',
		'Good evening',
		'Good evening'
	]);
});
