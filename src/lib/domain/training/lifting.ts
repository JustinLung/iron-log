/** Loading the bar, warming up, and numbers to propose from recent strength. */
import type { Lift, Session, Unit } from '../types.ts';
import { e1rmSeries } from './calc.ts';
import { addDays } from '../date.ts';
import { fromUnit, toUnit, type Rounding } from '../units.ts';

export const BARS: Record<Unit, number[]> = { kg: [20, 15, 10], lb: [45, 35, 15] };
export const PLATES: Record<Unit, number[]> = {
	kg: [25, 20, 15, 10, 5, 2.5, 1.25],
	lb: [45, 35, 25, 10, 5, 2.5]
};

/** The plates for one side, heaviest first, and the weight they make, which may fall short. */
export function platesPerSide(total: number, bar: number, sizes: number[]) {
	// Counted in hundredths, so that 1.25 adds up exactly.
	let left = Math.round(((total - bar) / 2) * 100);
	const plates: number[] = [];
	for (const size of sizes) {
		while (left >= Math.round(size * 100)) {
			plates.push(size);
			left -= Math.round(size * 100);
		}
	}
	const loaded = bar + 2 * plates.reduce((sum, p) => sum + p, 0);
	return { plates, loaded: Math.round(loaded * 100) / 100 };
}

const WARMUPS = [
	[0.4, 5],
	[0.55, 4],
	[0.7, 3],
	[0.8, 2],
	[0.9, 1]
];

/** The empty bar, then rising jumps below the working weight. All in the bar's unit. */
export function warmupSets(target: number, bar: number, step: number) {
	if (!(target > bar)) return [];
	const sets = [{ weight: bar, reps: 10 }];
	for (const [share, reps] of WARMUPS) {
		const weight = Math.round((target * share) / step) * step;
		if (weight > sets.at(-1)!.weight && weight < target) sets.push({ weight, reps });
	}
	return sets;
}

/** How far back an estimate still counts as current strength. */
const RECENT_DAYS = 42;

/** The best estimated 1RM of the six weeks up to a date, or 0. */
export function recentE1rm(sessions: Session[], lift: Lift, date: string) {
	const from = addDays(date, -RECENT_DAYS);
	const recent = e1rmSeries(sessions, lift).filter((p) => p.date >= from && p.date <= date);
	return Math.max(0, ...recent.map((p) => p.value));
}

/** A share of the estimate, rounded down so that it is never more than was shown. */
export function suggestTrainingMax(e1rm: number, percent: number, { roundTo, unit }: Rounding) {
	if (!e1rm) return null;
	const steps = Math.floor(toUnit((e1rm * percent) / 100, unit) / roundTo + 1e-9);
	return fromUnit(steps * roundTo, unit);
}

/** Meet weights go up in 2.5 kg at least. */
const MEET_STEP = 2.5;
const ATTEMPTS = [0.91, 0.96, 1.01];

/** An opener, a second and a third, in kg, from an estimated 1RM. */
export function suggestAttempts(e1rm: number): number[] | null {
	if (!e1rm) return null;
	let last = 0;
	return ATTEMPTS.map((share) => {
		const weight = Math.round((e1rm * share) / MEET_STEP) * MEET_STEP;
		return (last = Math.max(weight, last + MEET_STEP));
	});
}
