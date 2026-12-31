/** What is listed under the bell. */
import { addDays, formatDate } from '../date.ts';
import { consistency } from '../training/calc.ts';
import type { Db } from '../types.ts';

/** Only a coach's news names an athlete: opening it switches to them. */
export type Notice = { text: string; href: string; athleteId?: string };

/** How many unopened workouts are listed. */
const LISTED = 10;

/** The news newest first, then the reminders, which stay until what they are about is gone. */
export function notices(
	news: { text: string; date: string; sessionId: string; athleteId?: string }[],
	log: Db,
	todayIso: string
): Notice[] {
	const list: Notice[] = news.slice(0, LISTED).map((item) => ({
		text: `${item.text}, ${formatDate(item.date)}`,
		href: `/sessions/${item.sessionId}`,
		athleteId: item.athleteId
	}));
	const open = log.sessions.find((s) => s.status === 'in_progress');
	if (open) list.push({ text: `${open.name} is still in progress`, href: `/sessions/${open.id}` });
	const { missed } = consistency(log, addDays(todayIso, -14), todayIso);
	if (missed) {
		list.push({ text: `${missed} missed in the last two weeks`, href: '/analytics#consistency' });
	}
	for (const meet of log.competitions) {
		if (meet.status === 'upcoming' && meet.date >= todayIso) {
			list.push({
				text: `${meet.name} is on ${formatDate(meet.date)}`,
				href: `/competitions/${meet.id}`
			});
		}
	}
	return list;
}
