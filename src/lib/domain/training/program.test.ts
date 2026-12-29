import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	allBlocks,
	archiveBlock,
	copyBlock,
	currentBlock,
	newBlock,
	nextStart,
	ownRow,
	removeBlock
} from './program.ts';
import { plannedDone, swapExercise, toLogged, addExercise } from './log.ts';
import { programSchema, type Block, type Day, type Session } from '../types.ts';

const day: Day = {
	id: 'day',
	name: 'Squat',
	weekday: 0,
	durationMin: 60,
	exercises: [
		{
			id: 'exercise',
			exerciseId: 'comp-squat',
			tempo: '',
			restSec: 180,
			notes: '',
			sets: [{ id: 'set', type: 'working', sets: 3, reps: 5, weight: null, percent: null, rpe: 8 }]
		}
	]
};

test('a block starts on a Monday and has empty weeks', () => {
	const block = newBlock('Block 1', '2026-01-07', 3);
	assert.equal(block.startDate, '2026-01-05');
	assert.equal(block.weeks.length, 3);
	assert.deepEqual(block.weeks[0].days, []);
});

const twoBlockRow = () => {
	const row = ownRow(newBlock('Base', '2026-01-05', 2));
	row.blocks.push(newBlock('Peak', '2026-01-19', 1));
	return row;
};

test('a copied block starts where asked, with fresh ids all the way down', () => {
	const block = newBlock('Base', '2026-01-05', 2);
	block.weeks[0].days.push(structuredClone(day));
	const copy = copyBlock(structuredClone(block), '2026-03-09');

	assert.equal(copy.name, 'Base (copy)');
	assert.equal(copy.startDate, '2026-03-09');
	const ids = (b: Block) => [
		b.id,
		...b.weeks.flatMap((w) => [
			w.id,
			...w.days.flatMap((d) => [
				d.id,
				...d.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])
			])
		])
	];
	const before = new Set(ids(block));
	assert.ok(ids(copy).every((id) => !before.has(id)));
});

test('the next block starts after the last current one, and never in the past', () => {
	const row = twoBlockRow();
	assert.equal(nextStart([row], '2026-01-07'), '2026-01-26');
	assert.equal(nextStart([row], '2026-03-04'), '2026-03-09');
	row.archived = true;
	assert.equal(nextStart([row], '2026-01-07'), '2026-01-12');
});

test('a one-letter block still makes a row the schema accepts', () => {
	assert.ok(ownRow(newBlock('A', '2026-01-05', 1)).name.length >= 2);
});

test('removing a block drops its row only when it was alone in it', () => {
	const programs = [twoBlockRow()];
	const [first, second] = allBlocks(programs).map((b) => b.block.id);
	removeBlock(programs, first);
	assert.equal(programs.length, 1);
	removeBlock(programs, second);
	assert.equal(programs.length, 0);
});

test('archiving one block of a shared row leaves the others current', () => {
	const programs = [twoBlockRow()];
	const id = programs[0].blocks[0].id;
	archiveBlock(programs, id, true, '2026-01-07');
	assert.deepEqual(
		programs.map((p) => [p.archived, p.blocks.map((b) => b.name)]),
		[
			[false, ['Peak']],
			[true, ['Base']]
		]
	);
	assert.equal(programs[1].blocks[0].id, id);
	assert.equal(programs[1].archivedAt, '2026-01-07');

	archiveBlock(programs, id, false, '2026-01-08');
	assert.equal(programs[1].archived, false);
	assert.equal(programs[1].archivedAt, undefined);
});

test('the current block is the active one, else the next, else the last', () => {
	const programs = [twoBlockRow()];
	const name = (today: string) => currentBlock(programs, today)?.block.name;
	assert.equal(name('2026-01-20'), 'Peak');
	assert.equal(name('2026-01-01'), 'Base');
	assert.equal(name('2026-03-01'), 'Peak');
});

test('an old row hands its name and description to its blocks, once', () => {
	const old = (...names: string[]) => ({
		...ownRow(newBlock('x', '2026-01-05', 1)),
		namesBlocks: undefined,
		name: 'Meet prep',
		description: 'Peak for April',
		blocks: names.map((n) => newBlock(n, '2026-01-05', 1))
	});
	const read = (row: unknown) => programSchema.parse(row).blocks.map((b) => [b.name, b.objective]);

	assert.deepEqual(read(old('Block 1')), [['Meet prep', 'Peak for April']]);
	assert.deepEqual(read(old('Block 1', 'Taper')), [
		['Meet prep, block 1', 'Peak for April'],
		['Taper', 'Peak for April']
	]);

	const renamed = programSchema.parse(old('Block 1'));
	renamed.blocks[0].name = 'Block 2';
	renamed.blocks[0].objective = '';
	assert.deepEqual(read(renamed), [['Block 2', '']]);
});

test('planned exercises count once, however they were done', () => {
	const planned: Day = {
		...structuredClone(day),
		exercises: ['a', 'b'].map((id) => ({
			...structuredClone(day.exercises[0]),
			id,
			exerciseId: id
		}))
	};
	const session = {
		status: 'in_progress',
		exercises: toLogged(planned, () => 100)
	} as unknown as Session;
	let n = 0;
	const newId = () => `new-${n++}`;
	const finish = () => {
		for (const e of session.exercises) {
			for (const set of e.sets) if (set.status === 'pending') set.status = 'done';
		}
	};
	assert.equal(plannedDone(planned, session), 0);
	swapExercise(session, session.exercises[0], 'other', newId);
	addExercise(session, 'extra', newId);
	finish();
	assert.equal(plannedDone(planned, session), 2);
});
