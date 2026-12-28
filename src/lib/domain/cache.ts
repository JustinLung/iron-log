/** The last read of the database, kept on the device so that the app opens without a connection. */
import { z } from 'zod';
import {
	buildAthletes,
	COLUMNS,
	TABLES,
	type AthleteRow,
	type Hidden,
	type ItemRows,
	type Snapshot
} from './sync.ts';
import type { ExerciseDef } from './types.ts';

const accountSchema = z.object({
	id: z.string(),
	name: z.string(),
	role: z.enum(['coach', 'athlete'])
});
const cellSchema = z.object({
	athleteId: z.string(),
	table: z.enum([...TABLES, 'athletes']),
	id: z.string(),
	value: z.string()
});
const hiddenSchema = z.object({
	athleteId: z.string(),
	name: z.string(),
	counts: z.partialRecord(z.enum(TABLES), z.number())
});
const cacheSchema = z.object({
	account: accountSchema,
	cells: z.array(cellSchema),
	// The invalid rows themselves are not kept, so what the warning needs is.
	hidden: z.array(hiddenSchema).default([])
});

/** A cell never changes once made, and there are thousands, so each is written out only once. */
const written = new WeakMap<object, string>();
function cellText(cell: object) {
	let text = written.get(cell);
	if (text === undefined) written.set(cell, (text = JSON.stringify(cell)));
	return text;
}

export function serializeCache(
	account: z.infer<typeof accountSchema>,
	saved: Snapshot,
	hidden: Hidden[] = []
) {
	const cells = Array.from(saved.values(), cellText).join();
	return `{"account":${JSON.stringify(account)},"cells":[${cells}],"hidden":${JSON.stringify(hidden)}}`;
}

/** Null when there is nothing usable, so a damaged copy is the same as none. */
export function parseCache(raw: string | null, builtIn: ExerciseDef[]) {
	try {
		const { account, cells, hidden } = cacheSchema.parse(JSON.parse(raw ?? ''));
		const rows = new Map<string, { athlete: Record<string, unknown>; items: ItemRows }>();
		for (const cell of cells) {
			let row = rows.get(cell.athleteId);
			if (!row) {
				const items = Object.fromEntries(TABLES.map((t) => [t, [] as unknown[]])) as ItemRows;
				rows.set(cell.athleteId, (row = { athlete: { id: cell.athleteId }, items }));
			}
			const data: unknown = JSON.parse(cell.value);
			if (cell.table !== 'athletes') row.items[cell.table].push(data);
			else if ((COLUMNS as readonly string[]).includes(cell.id)) row.athlete[cell.id] = data;
		}
		const { athletes } = buildAthletes(
			[...rows.values()].map((r) => r.athlete as AthleteRow),
			(id) => rows.get(id)!.items,
			builtIn
		);
		return athletes.length ? { account, athletes, hidden } : null;
	} catch {
		return null;
	}
}
