/** The rows of one table as last read, so that only rows written since are downloaded again. */
import { z } from 'zod';
import { same } from './merge.ts';

export type ItemRow = { athlete_id: string; id: string; data?: unknown; revision?: number };

export const rowKey = (row: ItemRow) => `${row.athlete_id}/${row.id}`;

/** Where one athlete's table stands in the database. */
export type Version = { revision: number; removal: number };

/** One athlete's rows as held, by table, with the versions the database had when they were read. */
export type Held = {
	versions: Partial<Record<string, Version>>;
	rows: Partial<Record<string, ItemRow[]>>;
};

const heldSchema = z.object({
	versions: z.record(z.string(), z.object({ revision: z.number(), removal: z.number() })),
	rows: z.record(
		z.string(),
		z.array(
			z.object({ athlete_id: z.string(), id: z.string(), data: z.unknown(), revision: z.number() })
		)
	)
});

/** Undefined when there is nothing usable, so a damaged copy is the same as none. */
export function parseHeld(raw: string | null): Held | undefined {
	try {
		return heldSchema.parse(JSON.parse(raw ?? ''));
	} catch {
		return undefined;
	}
}

/**
 * How much of a table has to be read again: all of it when nothing is held, only rows written since
 * when none has gone, and otherwise the list of revisions. `now` is undefined when the database
 * does not keep versions.
 */
export function howToRead(rows: ItemRow[] | undefined, seen?: Version, now?: Version) {
	if (!rows) return 'all';
	if (!seen || !now || seen.removal !== now.removal || now.revision < seen.revision) return 'list';
	return now.revision === seen.revision ? 'none' : 'newer';
}

/** Puts rows written since over the ones held, adding the new ones at the end. */
export function upsertRows(known: ItemRow[], newer: ItemRow[]) {
	if (!newer.length) return known;
	const rows = new Map(known.map((r) => [rowKey(r), r]));
	for (const row of newer) rows.set(rowKey(row), row);
	return [...rows.values()];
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
