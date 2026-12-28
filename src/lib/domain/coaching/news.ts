/** What the other side has done that you have not opened yet. */
import { addDays } from '../date.ts';
import type { Db, Session, VideoComment } from '../types.ts';
import { sessionVideoIds } from '../video/video.ts';

const DAYS = 14;

const noteLength = (session: Session) =>
	session.exercises.reduce((sum, e) => sum + e.notes.length, session.notes.length);

const commentsBy = (author: VideoComment['author'], session: Session, comments: VideoComment[]) => {
	const videos = new Set(sessionVideoIds(session));
	return comments.filter((c) => c.author === author && videos.has(c.videoId));
};

/** When the last of them was written, so that deleting one does not make the rest news again. */
const latest = (comments: VideoComment[]) => Math.max(0, ...comments.map((c) => c.createdAt));

const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

/**
 * Changes when a session is finished or gains a video, a note or a comment from the athlete, which
 * makes it news to the coach again.
 */
export function signature(session: Session, comments: VideoComment[] = []) {
	const said = latest(commentsBy('athlete', session, comments));
	// Left off when there are none, so that what was opened before comments stays opened.
	return `${session.status}|${sessionVideoIds(session).length}|${noteLength(session)}${
		said ? `|${said}` : ''
	}`;
}

export const newsKey = (athleteId: string, sessionId: string) => `${athleteId}/${sessionId}`;

const list = new Intl.ListFormat('en-GB');

/**
 * What athletes have logged that the coach has not opened yet. Each comes with the `key` and
 * `signature` that mark it as opened.
 */
export function coachNews(
	athletes: { id: string; log: Db }[],
	seen: Record<string, string>,
	todayIso: string
) {
	const from = addDays(todayIso, -DAYS);
	return athletes
		.flatMap(({ id, log }) =>
			log.sessions.flatMap((session) => {
				const videos = sessionVideoIds(session).length;
				const notes = noteLength(session) > 0;
				const said = commentsBy('athlete', session, log.comments);
				const done = session.status === 'completed';
				// A comment on an old session is still new.
				const recent = session.date >= from || said.some((c) => c.createdAt >= Date.parse(from));
				if (!recent || (!done && !videos && !notes)) return [];
				const key = newsKey(id, session.id);
				const current = signature(session, log.comments);
				const opened = seen[key]?.split('|');
				const now = current.split('|');
				// The comment part only counts when it is newer than what was opened.
				if (
					opened &&
					opened.slice(0, 3).join() === now.slice(0, 3).join() &&
					Number(opened[3] ?? 0) >= Number(now[3] ?? 0)
				) {
					return [];
				}
				const swaps = session.exercises.filter((e) => e.replaces).length;
				const added = session.exercises.filter((e) => e.added).length;
				const extras = [
					swaps && count(swaps, 'swapped exercise'),
					added && count(added, 'added exercise'),
					videos && count(videos, 'video'),
					notes && 'a note',
					said.length && count(said.length, 'comment')
				].filter((x): x is string => !!x);
				const text =
					`${log.athlete.name} ${done ? 'finished' : 'logged'} ${session.name}` +
					(extras.length ? `, with ${list.format(extras)}` : '');
				return [
					{
						athleteId: id,
						sessionId: session.id,
						date: session.date,
						text,
						key,
						signature: current
					}
				];
			})
		)
		.sort((a, b) => b.date.localeCompare(a.date));
}

export const replyKey = (athleteId: string, sessionId: string) =>
	`comments/${athleteId}/${sessionId}`;

export const replySignature = (session: Session, comments: VideoComment[]) =>
	String(latest(commentsBy('coach', session, comments)));

/** Sessions with comments from the coach that the athlete has not opened. */
export function athleteNews(athleteId: string, log: Db, seen: Record<string, string>) {
	return log.sessions
		.flatMap((session) => {
			const signature = replySignature(session, log.comments);
			const said = Number(signature);
			const key = replyKey(athleteId, session.id);
			if (!said || Number(seen[key] ?? 0) >= said) return [];
			const text = `Your coach commented on ${session.name}`;
			return [{ sessionId: session.id, date: session.date, text, key, signature }];
		})
		.sort((a, b) => b.date.localeCompare(a.date));
}
