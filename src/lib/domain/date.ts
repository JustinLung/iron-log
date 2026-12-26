/** All dates are local calendar days as YYYY-MM-DD. Noon avoids DST edges. */
export const parseDate = (iso: string) => new Date(`${iso}T12:00:00`);

export function toIso(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(iso: string, days: number): string {
	const date = parseDate(iso);
	date.setDate(date.getDate() + days);
	return toIso(date);
}

/** Monday of the week containing the date. */
export const weekStart = (iso: string) => addDays(iso, -((parseDate(iso).getDay() + 6) % 7));

export const today = () => toIso(new Date());

export const formatDate = (iso: string, options?: Intl.DateTimeFormatOptions) =>
	parseDate(iso).toLocaleDateString('en-GB', options ?? { day: 'numeric', month: 'short' });

export const formatDayDate = (iso: string) =>
	formatDate(iso, { weekday: 'long', day: 'numeric', month: 'short' });

export const formatFullDate = (iso: string) =>
	formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' });

export const formatClock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** For the local time of day. The small hours still count as evening. */
export function greeting(now = new Date()): string {
	const hour = now.getHours();
	if (hour < 5 || hour >= 18) return 'Good evening';
	return hour < 12 ? 'Good morning' : 'Good afternoon';
}
