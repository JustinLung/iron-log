import type { Athlete } from '../types';

/** IPF bodyweight categories, Technical Rules 2026. `juniorOnly` is for sub-juniors and juniors. */
export const IPF_CLASSES: Record<Athlete['sex'], { value: string; juniorOnly?: boolean }[]> = {
	male: [
		{ value: '53 kg', juniorOnly: true },
		{ value: '59 kg' },
		{ value: '66 kg' },
		{ value: '74 kg' },
		{ value: '83 kg' },
		{ value: '93 kg' },
		{ value: '105 kg' },
		{ value: '120 kg' },
		{ value: '120+ kg' }
	],
	female: [
		{ value: '43 kg', juniorOnly: true },
		{ value: '47 kg' },
		{ value: '52 kg' },
		{ value: '57 kg' },
		{ value: '63 kg' },
		{ value: '69 kg' },
		{ value: '76 kg' },
		{ value: '84 kg' },
		{ value: '84+ kg' }
	]
};

const ALL = Object.values(IPF_CLASSES).flat();

export const isListed = (value: string, sex: Athlete['sex']) =>
	IPF_CLASSES[sex].some((c) => c.value === value);

/**
 * The value to show as selected for a saved weight class, which may have been typed freely. Another
 * spelling of an IPF class becomes that class, and a class of the other category is cleared. Anything
 * else is kept, so that saving a form does not change it unasked.
 */
export function selectedClass(saved: string, sex: Athlete['sex']): string {
	const [, sign, number, plus] = /^\s*([+-]?)\s*(\d+)\s*(\+?)\s*(?:kg)?\s*$/i.exec(saved) ?? [];
	const spelled = number ? `${number}${sign === '+' || plus ? '+' : ''} kg` : saved.trim();
	if (isListed(spelled, sex)) return spelled;
	return ALL.some((c) => c.value === spelled) ? '' : saved;
}
