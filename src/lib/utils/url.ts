import { goto } from '$app/navigation';
import { page } from '$app/state';

/** Filters live in the query string, so a view can be reloaded and shared. */
export const setParam = (key: string, value: string) => setParams({ [key]: value });

/** Changes several at once: a second `setParam` would start from the URL before the first. */
export function setParams(params: Record<string, string>) {
	const url = new URL(page.url);
	for (const [key, value] of Object.entries(params)) {
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
	}
	goto(url, { replaceState: true, keepFocus: true, noScroll: true });
}

/** Takes the same `[value, label]` options as Segmented, so each list is written once. */
export function param<T extends string>(
	key: string,
	options: readonly (readonly [T, ...unknown[]])[],
	fallback: T
): T {
	const value = page.url.searchParams.get(key);
	return options.find(([option]) => option === value)?.[0] ?? fallback;
}
