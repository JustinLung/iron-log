/** Videos on their way to storage: where each belongs, and what to do when sending one fails. */
import { z } from 'zod';
import { videoSchema, type Db, type SetVideo } from '../types.ts';

export const targetSchema = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('set'), sessionId: z.string(), setId: z.string() }),
	z.object({ kind: z.literal('record'), recordId: z.string() }),
	z.object({ kind: z.literal('exercise'), exerciseId: z.string() })
]);
export type Target = z.infer<typeof targetSchema>;

export const uploadSchema = z.object({
	/** The video's id. */
	id: z.string(),
	accountId: z.string(),
	athleteId: z.string(),
	target: targetSchema,
	video: videoSchema,
	/** Why it will not be tried again. */
	problem: z.string().optional()
});
export type Upload = z.infer<typeof uploadSchema>;

/** A coach may only store files under this prefix (migration 0004). */
export const videoPrefix = (target: Target) => (target.kind === 'exercise' ? 'exercise-' : '');

export const sameTarget = (a: Target, b: Target) => JSON.stringify(a) === JSON.stringify(b);

type Holder = { video?: SetVideo };

/** The set, record or exercise a video belongs on, if it is still in the log. */
export function holderOf(log: Db, target: Target): Holder | undefined {
	if (target.kind === 'record') return log.records.find((r) => r.id === target.recordId);
	if (target.kind === 'exercise') return log.exercises.find((e) => e.id === target.exerciseId);
	const session = log.sessions.find((s) => s.id === target.sessionId);
	return session?.exercises.flatMap((e) => e.sets).find((s) => s.id === target.setId);
}

/**
 * What a failed upload means. `done` when the file is already there, `retry` when trying later can
 * help, otherwise why it cannot.
 */
export function uploadFailure(status: number | undefined): 'done' | 'retry' | { problem: string } {
	if (status === 409) return 'done';
	if (status === 413) {
		return {
			problem: 'The video is larger than your Supabase plan allows. The free plan stops at 50 MB.'
		};
	}
	// No answer, a lapsed session, a lock or a busy server all pass.
	if (!status || status >= 500 || [401, 408, 423, 429, 460].includes(status)) return 'retry';
	if (status === 403) {
		return {
			problem:
				'The database refused this video. It takes video from athletes with a coach, up to 500 MB each.'
		};
	}
	return { problem: `The upload was refused (${status}).` };
}

export type LocalVideo = { target: Target; video: SetVideo };

/** Videos `source` has on items that `target` holds without one. */
export function missingVideos(source: Db, target: Db, role: 'coach' | 'athlete'): LocalVideo[] {
	const athlete = role === 'athlete';
	const sets = athlete
		? source.sessions.flatMap((session) =>
				session.exercises.flatMap((e) =>
					e.sets.map((set) => ({
						target: { kind: 'set', sessionId: session.id, setId: set.id } as Target,
						video: set.video
					}))
				)
			)
		: [];
	const records = athlete
		? source.records.map((r) => ({
				target: { kind: 'record', recordId: r.id } as Target,
				video: r.video
			}))
		: [];
	const exercises = source.exercises
		.filter((e) => e.custom)
		.map((e) => ({ target: { kind: 'exercise', exerciseId: e.id } as Target, video: e.video }));
	return [...sets, ...records, ...exercises].flatMap((item) => {
		const holder = holderOf(target, item.target);
		return item.video && holder && !holder.video
			? [{ target: item.target, video: item.video }]
			: [];
	});
}
