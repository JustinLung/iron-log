const BUCKET = 'training-videos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Answer<T> = PromiseLike<{ data: T | null; error: unknown }>;
/** The part of the Supabase client used here. */
export type Client = {
	from(table: string): {
		select(columns: string): {
			eq(column: string, value: string): { maybeSingle(): Answer<unknown> };
		};
	};
	storage: {
		from(bucket: string): {
			list(folder: string, options: { limit: number }): Answer<{ name: string }[]>;
			remove(paths: string[]): Answer<unknown>;
		};
	};
};

/** Empties the athlete's folder, unless the athlete still exists. Returns how many files went. */
export async function removeOrphanedVideos(client: Client, athleteId: string) {
	// Anything else could name the whole bucket or someone else's folder.
	if (!UUID.test(athleteId)) return 0;
	const athlete = await client.from('athletes').select('id').eq('id', athleteId).maybeSingle();
	if (athlete.error) throw athlete.error;
	if (athlete.data) return 0;
	const bucket = client.storage.from(BUCKET);
	let removed = 0;
	for (;;) {
		const page = await bucket.list(athleteId, { limit: 100 });
		if (page.error) throw page.error;
		if (!page.data?.length) return removed;
		const result = await bucket.remove(page.data.map((f) => `${athleteId}/${f.name}`));
		if (result.error) throw result.error;
		// Nothing gone would mean listing the same files for ever.
		const gone = (result.data as unknown[] | null)?.length ?? 0;
		if (!gone) throw new Error('The files could not be removed');
		removed += gone;
	}
}
