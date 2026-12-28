/** One line on the records page for each set, however many records that set holds. */

export type RecordRow = {
	kind: string;
	weight: number;
	reps: number;
	date: string;
	/** What was lifted. Rows without it, such as totals, are never put together. */
	exerciseId?: string;
};

/** Rows of the same exercise, day, weight and reps, in the order each set first appears. */
export function bySet<T extends RecordRow>(rows: T[], shown: (kg: number) => number) {
	const lines = new Map<string, T[]>();
	for (const [i, row] of rows.entries()) {
		const key = row.exerciseId
			? // As shown, so that one typed in pounds meets the same set in the log.
				`${row.exerciseId} ${row.date} ${shown(row.weight)} ${row.reps}`
			: `row ${i}`;
		const line = lines.get(key);
		if (line) line.push(row);
		else lines.set(key, [row]);
	}
	return [...lines].map(([key, records]) => ({ key, records }));
}
