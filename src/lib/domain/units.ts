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

/** Form messages give their limits in kg; this gives them in the unit being typed. */
export const unitMessage = (message: string | undefined, unit: Unit = 'kg') =>
	unit === 'kg'
		? message
		: message?.replace(
				/(\d+) to (\d+) kg/,
				(_, min, max) => `${Math.ceil(toUnit(+min, unit))} to ${Math.floor(toUnit(+max, unit))} lb`
			);

/** Meets are loaded in kg, in steps of 2.5, so say when a weight typed in pounds is not one. */
export function kgNote(kg: number) {
	const loadable = Math.abs(kg / 2.5 - Math.round(kg / 2.5)) < 0.001;
	return `${Math.round(kg * 10) / 10} kg${loadable ? '' : ', not a 2.5 kg step'}`;
}
