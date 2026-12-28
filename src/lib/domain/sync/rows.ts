/** The rows of one table as last read, so that only rows written since are downloaded again. */
import { z } from 'zod';
import { same } from './merge.ts';

export type ItemRow = { athlete_id: string; id: string; data?: unknown; revision?: number };

export const rowKey = (row: ItemRow) => `${row.athlete_id}/${row.id}`;

const keptSchema = z.array(
	z.object({ athlete_id: z.string(), id: z.string(), data: z.unknown(), revision: z.number() })
);

/** Undefined when there is nothing usable, so a damaged copy is the same as none. */
export function parseRows(raw: string | null): ItemRow[] | undefined {
	try {
		return keptSchema.parse(JSON.parse(raw ?? ''));
	} catch {
		return undefined;
	}
}

/**
 * Brings `known` up to the list of what the database holds now. `fetch` reads the rows that are
 * missing or have moved on. `changed` is false when `known` was already right.
 */
export async function catchUp(
	known: ItemRow[],
	index: ItemRow[],
	fetch: (stale: ItemRow[]) => Promise<ItemRow[]>
) {
	const held = new Map(known.map((r) => [rowKey(r), r]));
	const current = (r: ItemRow) => {
		const row = held.get(rowKey(r));
		return row?.revision === r.revision ? row : undefined;
	};
	const stale = index.filter((r) => !current(r));
	const fetched = new Map((await fetch(stale)).map((r) => [rowKey(r), r]));
	// Built from the list, so that deleted rows drop out. One deleted since is skipped.
	const rows = index.flatMap((r) => {
		const row = fetched.get(rowKey(r)) ?? current(r);
		return row ? [row] : [];
	});
	const changed = !same(known.map(rowKey), rows.map(rowKey)) || stale.length > 0;
	return { rows, changed };
}
