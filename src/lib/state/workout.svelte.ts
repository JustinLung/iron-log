import { goto } from '$app/navigation';
import { plannedSessions } from '#lib/domain/training/calc.ts';
import { formatDayDate, today } from '#lib/domain/date.ts';
import { store } from '#lib/store/db.svelte.ts';

/** A start on another day than planned, waiting for the athlete to confirm it. */
export const offDay = $state({ open: false, dayId: '', title: '', body: '', action: '' });

/** Opens the day's session, starting it first if needed. */
export const openWorkout = (dayId: string) => goto(`/sessions/${store.startSession(dayId)}`);

/**
 * For Start buttons that do not show the planned date themselves: as openWorkout, but asks
 * first before starting a day that is not planned for today. Logging from a sheet does not ask.
 */
export function startWorkout(dayId: string) {
	const plan = plannedSessions(store.db).find((p) => p.dayId === dayId);
	const now = today();
	if (!plan || plan.date === now || store.db.sessions.some((s) => s.dayId === dayId)) {
		openWorkout(dayId);
		return;
	}
	const early = plan.date > now;
	Object.assign(offDay, {
		open: true,
		dayId,
		title: early ? 'Start this workout early?' : 'Do this workout today?',
		body: `${plan.name} ${early ? 'is' : 'was'} planned for ${formatDayDate(plan.date)}. It will be recorded under today, ${formatDayDate(now)}.`,
		action: early ? 'Start early' : 'Start today'
	});
}
