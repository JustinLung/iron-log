import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	blockWeek,
	calendarEntries,
	splitName,
	summariseSets,
	tally,
	tallyParts,
	type CalendarEntry
} from './calendar.ts';
import { createSeed } from '../../data/seed.ts';
import { weekStart } from '../date.ts';

const NOW = '2026-12-26';

test('warm-ups are dropped and matching sets are counted together', () => {
	const set = { type: 'working' as const, count: 1, reps: 3, weight: 185, rpe: null };
	assert.equal(
		summariseSets([
			{ ...set, type: 'warmup', weight: 100 },
			{ ...set, type: 'top', weight: 205, rpe: 8 },
			set,
			set
		]),
		'1×3 @ 205 kg, RPE 8, then 2×3 @ 185 kg'
	);
	assert.equal(
		summariseSets([
			{ ...set, rpe: 7.5 },
			{ ...set, rpe: 7 }
		]),
		'2×3 @ 185 kg, RPE 7–7.5'
	);
});

test('primary and secondary are split off the session name', () => {
	assert.deepEqual(splitName('Primary squat and lower body'), {
		rank: 'Primary',
		title: 'Squat + lower body'
	});
	assert.deepEqual(splitName('Arms'), { rank: '', title: 'Arms' });
});

test('each planned day appears once, as logged, missed, today or planned', () => {
	const db = createSeed(NOW);
	const entries = [...calendarEntries(db, NOW).values()].flat();
	assert.equal(new Set(entries.map((e) => e.dayId)).size, entries.length);
	for (const entry of entries) {
		if (entry.sessionId) continue;
		const expected = entry.date < NOW ? 'missed' : entry.date === NOW ? 'today' : 'planned';
		assert.equal(entry.status, expected);
	}
	const counts = tally(entries);
	assert.equal(counts.done + counts.missed + counts.left, entries.length);
});

test('a week is numbered within its block', () => {
	const db = createSeed(NOW);
	const { block } = blockWeek(db, weekStart(NOW))!;
	assert.equal(block.status, 'active');
	assert.equal(blockWeek(db, weekStart(block.startDate))!.number, 1);
	assert.equal(blockWeek(db, '2020-01-06'), undefined);
});

test('a planned variation shows the weight its percentage works out to', () => {
	const db = createSeed(NOW);
	const day = db.programs[0].blocks.at(-1)!.weeks.at(-1)!.days[0];
	const exercise = day.exercises.find((e) => e.exerciseId === 'pause-squat')!;
	for (const set of exercise.sets) Object.assign(set, { weight: null, percent: 70 });
	const entry = [...calendarEntries(db, NOW).values()].flat().find((e) => e.dayId === day.id)!;
	const weight = Math.round((db.athlete.trainingMax.squat * 0.7) / 2.5) * 2.5;
	assert.match(entry.exercises[0].sets, new RegExp(`@ ${weight} kg`));
});

test('the tally in words leaves out what there is none of', () => {
	const entries = (['done', 'skipped', 'missed', 'planned'] as const).map(
		(status) => ({ status }) as CalendarEntry
	);
	assert.deepEqual(tallyParts(entries, 'to do'), [
		'1\u00a0done',
		'2\u00a0missed',
		'1\u00a0to\u00a0do'
	]);
	assert.deepEqual(tallyParts(entries.slice(0, 1), 'to do'), ['1\u00a0done']);
});
