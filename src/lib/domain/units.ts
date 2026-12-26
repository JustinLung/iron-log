/** The log is always in kg. Pounds are only how a weight is shown and typed in. */
import type { Unit } from './types.ts';

const KG_PER_LB = 0.45359237;

export type Rounding = { roundTo: number; unit?: Unit };

export const toUnit = (kg: number, unit: Unit = 'kg') =>
	unit === 'kg' ? kg : Math.round((kg / KG_PER_LB) * 10) / 10;

/** Kept to the gram, so that what was typed in pounds reads back the same. */
export const fromUnit = (value: number, unit: Unit = 'kg') =>
	unit === 'kg' ? value : Math.round(value * KG_PER_LB * 1000) / 1000;

/** For a form field that was filled in with `toUnit(kg)`: untouched, it keeps the exact weight. */
export const keep = (value: number, kg: number | null | undefined, unit: Unit = 'kg') =>
	kg != null && value === toUnit(kg, unit) ? kg : fromUnit(value, unit);

/** To a step of the plates in use, which are counted in the unit they are stamped with. */
export function roundWeight(kg: number, { roundTo, unit = 'kg' }: Rounding) {
	return fromUnit(Math.round(toUnit(kg, unit) / roundTo) * roundTo, unit);
}

export const formatWeight = (kg: number, unit: Unit = 'kg') => `${toUnit(kg, unit)} ${unit}`;

/** What percentage weights round to when the unit is first chosen. */
export const DEFAULT_STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };
