/** Weights as the selected athlete reads them. */
import { formatWeight, toUnit } from '#lib/domain/units.ts';
import { store } from '#lib/store/db.svelte.ts';

export const unit = () => store.db.settings.unit;
export const shown = (kg: number) => toUnit(kg, unit());
export const weight = (kg: number) => formatWeight(kg, unit());
/** A total such as a workout's volume, whole and with separators. */
export const volume = (kg: number) => `${Math.round(shown(kg)).toLocaleString()} ${unit()}`;
