/**
 * Building and arranging blocks. A program is only the row a block is saved in: a new block gets one
 * of its own, and older rows may hold several.
 */
import { blockEnd, blockStatus, setArchived } from './calc.ts';
import { addDays, weekStart } from '../date.ts';
import type { Block, Day, Program } from '../types.ts';

export function newBlock(name: string, startDate: string, weeks: number) {
	return {
		id: crypto.randomUUID() as string,
		name,
		startDate: weekStart(startDate),
		objective: '',
		status: 'planned' as const,
		weeks: Array.from({ length: weeks }, () => ({
			id: crypto.randomUUID() as string,
			days: [] as Day[]
		}))
	};
}

/** The row a block is saved in. Its name is never shown, but has to satisfy the schema. */
export function ownRow(block: Block): Program {
	return {
		id: crypto.randomUUID(),
		name: block.name.trim().padEnd(2, '.'),
		description: '',
		startDate: block.startDate,
		archived: false,
		namesBlocks: true,
		blocks: [block]
	};
}

/** Every block with the row that holds it, earliest first. */
export const allBlocks = (programs: Program[]) =>
	programs
		.flatMap((program) => program.blocks.map((block) => ({ program, block })))
		.sort((a, b) => a.block.startDate.localeCompare(b.block.startDate));

/** The block being trained, else the next one, else the last one. */
export function currentBlock(programs: Program[], today: string) {
	const blocks = allBlocks(programs);
	const is = (status: Block['status']) => (b: (typeof blocks)[number]) =>
		blockStatus(b.block, today) === status;
	return blocks.find(is('active')) ?? blocks.find(is('planned')) ?? blocks.at(-1);
}

/** Gives a copied day fresh ids, in place. */
export function freshDay(day: Day): Day {
	day.id = crypto.randomUUID();
	for (const exercise of day.exercises) {
		exercise.id = crypto.randomUUID();
		for (const set of exercise.sets) set.id = crypto.randomUUID();
	}
	return day;
}

/** The first Monday after `today` on which none of the current blocks is still running. */
export function nextStart(programs: Program[], today: string): string {
	return allBlocks(programs.filter((p) => !p.archived)).reduce(
		(start, { block }) => {
			const end = blockEnd(block);
			return end > start ? end : start;
		},
		weekStart(addDays(today, 7))
	);
}

/** Turns a copy of a block into a new planned one, in place. */
export function copyBlock(copy: Block, startDate: string): Block {
	copy.id = crypto.randomUUID();
	copy.name = `${copy.name} (copy)`;
	copy.status = 'planned';
	copy.startDate = startDate;
	for (const week of copy.weeks) {
		week.id = crypto.randomUUID();
		week.days.forEach(freshDay);
	}
	return copy;
}

/** Takes a block out, along with its row when nothing else is in it. */
export function removeBlock(programs: Program[], blockId: string) {
	const program = programs.find((p) => p.blocks.some((b) => b.id === blockId));
	if (!program) return;
	program.blocks = program.blocks.filter((b) => b.id !== blockId);
	if (!program.blocks.length) programs.splice(programs.indexOf(program), 1);
}

/**
 * Archives or restores one block. Archiving is kept on the row, so a block that shares one moves to
 * a row of its own first. An archived block stays on the plan up to `today`.
 */
export function archiveBlock(
	programs: Program[],
	blockId: string,
	archived: boolean,
	today: string
) {
	let program = programs.find((p) => p.blocks.some((b) => b.id === blockId));
	if (!program) return;
	if (program.blocks.length > 1) {
		const index = program.blocks.findIndex((b) => b.id === blockId);
		const [block] = program.blocks.splice(index, 1);
		const row = ownRow(block);
		row.archived = program.archived;
		if (program.archivedAt) row.archivedAt = program.archivedAt;
		programs.push(row);
		program = programs.at(-1)!;
	}
	setArchived(program, archived, today);
}
