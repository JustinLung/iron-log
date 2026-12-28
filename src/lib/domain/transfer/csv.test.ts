import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionsCsv } from './csv.ts';
import type { Session } from '../types.ts';

const session = (date: string, extra: Partial<Session> = {}): Session => ({
	id: date,
	dayId: null,
	name: 'Heavy, "squat" day',
	week: 'Week 1',
	date,
	status: 'completed',
	startedAt: null,
	durationMin: 60,
	notes: '=HYPERLINK("x")',
	exercises: [],
	...extra
});

test('writes one row per set, oldest first, with quoting and formulas defused', () => {
	const squat = {
		id: 'e',
		exerciseId: 'comp-squat',
		restSec: 180,
		tempo: '',
		coachNotes: '',
		notes: 'two\nlines',
		sets: [
			{
				id: 's',
				type: 'top' as const,
				targetReps: 3,
				targetWeight: 180,
				targetRpe: 8,
				weight: 182.5,
				reps: 3,
				rpe: null,
				targetVelocity: 0.45,
				velocity: 0.42,
				lastVelocity: 0.35,
				status: 'done' as const
			}
		]
	};
	const csv = sessionsCsv(
		[session('2026-02-02', { exercises: [squat] }), session('2026-01-05')],
		() => 'Squat'
	);
	const [header, empty, set, ...rest] = csv.split('\r\n');
	assert.equal(rest.length, 0);
	assert.equal(header.split(',').length, 22);
	assert.equal(
		empty,
		`2026-01-05,"Heavy, ""squat"" day",Week 1,completed,,,,,,,,,,,,,,,,,"'=HYPERLINK(""x"")",`
	);
	assert.equal(
		set,
		`2026-02-02,"Heavy, ""squat"" day",Week 1,completed,Squat,1,Top set,3,180,8,0.45,3,182.5,,0.42,0.35,17,done,"two\nlines",,"'=HYPERLINK(""x"")",`
	);
});

test('defuses formulas that a ";" separator would split into their own cell', () => {
	const notes = (value: string) =>
		sessionsCsv([session('2026-01-05', { name: 'Day', notes: value })], () => '')
			.split(',,,,,,,,,,,,,,,,,')[1]
			.slice(0, -1); // the empty bodyweight column

	assert.equal(notes('x;=1+1;y'), `"x;'=1+1;y"`);
	assert.equal(notes('x\n=1+1'), `"x\n'=1+1"`);
	assert.equal(notes('x\r\n@SUM(A1)'), `"x\r\n'@SUM(A1)"`);
	assert.equal(notes('x;"=1+1"'), `"x;'""=1+1"""`);
	assert.equal(notes('\rx'), `"'\rx"`);
	// Ordinary punctuation is left alone.
	assert.equal(notes('slow; then fast - "paused"'), `"slow; then fast - ""paused"""`);
});
