/** Building and copying programs. */
import { setArchived } from './calc.ts';
import { addDays, weekStart } from '../date.ts';
import type { Day, Program } from '../types.ts';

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

/** An empty program of one block. */
export function newProgram(
	name: string,
	description: string,
	startDate: string,
	weeks: number
): Program {
	return {
		id: crypto.randomUUID(),
		name,
		description,
		startDate,
		archived: false,
		blocks: [newBlock('Block 1', startDate, weeks)]
	};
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

/** Turns a copy of a program into a new one starting the week after `today`, in place. */
export function copyProgram(copy: Program, today: string): Program {
	copy.id = crypto.randomUUID();
	copy.name = `${copy.name} (copy)`;
	setArchived(copy, false, today);
	let cursor = weekStart(addDays(today, 7));
	copy.startDate = cursor;
	for (const block of copy.blocks) {
		block.id = crypto.randomUUID();
		block.status = 'planned';
		block.startDate = cursor;
		cursor = addDays(cursor, block.weeks.length * 7);
		for (const week of block.weeks) {
			week.id = crypto.randomUUID();
			week.days.forEach(freshDay);
		}
	}
	return copy;
}
