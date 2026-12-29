/** Adding a log kept in a browser, or exported from one, to an account. Nothing is replaced. */
import { parseWorkspace, type Role } from '../workspace.ts';
import { dbSchema, type Db } from '../types.ts';
import { logVideoIds } from '../video/video.ts';

/** The logs in an exported file or in browser storage. Throws when it is neither. */
export function readLogs(raw: string): Db[] {
	const data: unknown = JSON.parse(raw);
	const single = dbSchema.safeParse(data);
	if (single.success) return [single.data];
	return parseWorkspace(data, () => 'imported').athletes.map((a) => a.log);
}

const missing = <T extends { id: string }>(from: T[], into: T[]) => {
	const held = new Set(into.map((item) => item.id));
	return from.filter((item) => !held.has(item.id));
};

const bare = <T extends { video?: unknown }>(item: T) => {
	const copy = { ...item };
	delete copy.video;
	return copy;
};

/**
 * What `source` has that `target` lacks, out of what this side may write: the coach the program,
 * the athlete what they did. Videos are left off: their files are sent separately (`missingVideos`).
 */
export function additions(source: Db, target: Db, role: Role) {
	const athlete = role === 'athlete';
	const sessions = athlete ? missing(source.sessions, target.sessions) : [];
	return {
		programs: athlete ? [] : missing(source.programs, target.programs),
		sessions: sessions.map((session) => ({
			...session,
			exercises: session.exercises.map((e) => ({ ...e, sets: e.sets.map(bare) }))
		})),
		records: athlete ? missing(source.records, target.records).map(bare) : [],
		competitions: athlete ? missing(source.competitions, target.competitions) : [],
		exercises: missing(
			source.exercises.filter((e) => e.custom),
			target.exercises
		).map(bare)
	};
}

export type Additions = ReturnType<typeof additions>;

const NOUNS = {
	programs: 'training block',
	sessions: 'workout',
	records: 'record',
	competitions: 'meet',
	exercises: 'custom exercise'
};

/** Such as "3 workouts and 1 meet", or nothing when there is nothing to add. */
export function describeAdditions(found: Additions) {
	const parts = (Object.keys(NOUNS) as (keyof typeof NOUNS)[]).flatMap((key) => {
		// A row from before may hold several blocks.
		const n =
			key === 'programs' ? found.programs.flatMap((p) => p.blocks).length : found[key].length;
		return n ? [`${n} ${NOUNS[key]}${n === 1 ? '' : 's'}`] : [];
	});
	const last = parts.pop();
	return parts.length ? `${parts.join(', ')} and ${last}` : (last ?? '');
}

export function addTo(target: Db, found: Additions) {
	target.programs.push(...found.programs);
	target.sessions.push(...found.sessions);
	target.records.push(...found.records);
	target.competitions.push(...found.competitions);
	target.exercises.push(...found.exercises);
}

/**
 * This side's comments on videos the account has or is about to get. The database takes them only
 * under the writer's own name, so the other side's stay behind.
 */
export function missingComments(source: Db, target: Db, role: Role, incoming: string[]) {
	const videos = new Set([...logVideoIds(target), ...incoming]);
	return missing(source.comments, target.comments).filter(
		(c) => c.author === role && videos.has(c.videoId)
	);
}
