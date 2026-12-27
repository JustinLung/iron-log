import { addDays, today } from '../domain/date.ts';

export const RANGES = [
	['30d', '30 days', 30],
	['90d', '90 days', 90],
	['6m', '6 months', 182],
	['1y', '1 year', 365],
	['all', 'All time', 36500]
] as const;

export const rangeStart = (key: (typeof RANGES)[number][0]) =>
	addDays(today(), -RANGES.find((r) => r[0] === key)![2]);
