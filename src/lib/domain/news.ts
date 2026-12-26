/** What athletes have logged that the coach has not opened yet. */
import { addDays } from './date.ts';
import type { Db, Session } from './types.ts';
import { sessionVideoIds } from './video.ts';

const DAYS = 14;

const noteLength = (session: Session) =>
	session.exercises.reduce((sum, e) => sum + e.notes.length, session.notes.length);

/** Changes when a session is finished or gains a video or a note, which makes it news again. */
export const signature = (session: Session) =>
	`${session.status}|${sessionVideoIds(session).length}|${noteLength(session)}`;

export const newsKey = (athleteId: string, sessionId: string) => `${athleteId}/${sessionId}`;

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
				const done = session.status === 'completed';
				if (session.date < from || (!done && !videos && !notes)) return [];
				if (seen[newsKey(id, session.id)] === signature(session)) return [];
				const extras = [
					videos && `${videos} ${videos === 1 ? 'video' : 'videos'}`,
					notes && 'a note'
				].filter(Boolean);
				const text =
					`${log.athlete.name} ${done ? 'finished' : 'logged'} ${session.name}` +
					(extras.length ? `, with ${extras.join(' and ')}` : '');
				return [{ athleteId: id, sessionId: session.id, date: session.date, text }];
			})
		)
		.sort((a, b) => b.date.localeCompare(a.date));
}
