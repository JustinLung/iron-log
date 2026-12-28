/** Three-way merge of two edits of the same saved item. */

type Obj = Record<string, unknown>;
export type Side = 'mine' | 'theirs';

const isObject = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** Equal content, whatever order the keys are in. */
export function same(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (Array.isArray(a)) {
		return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
	}
	if (!isObject(a) || !isObject(b)) return false;
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
}

const hasIds = (list: unknown[]) => list.every((v) => isObject(v) && typeof v.id === 'string');

/**
 * Combines what `mine` and `theirs` each changed from `base`. Where both changed the same thing
 * differently, `prefer` wins and `clashed` says that it had to. Lists whose entries have ids are
 * matched by id, so that a set added on one device and another edited on the other both survive.
 */
export function merge(base: unknown, mine: unknown, theirs: unknown, prefer: Side = 'mine') {
	let clashed = false;

	function clash(a: unknown, b: unknown) {
		clashed = true;
		return prefer === 'mine' ? a : b;
	}

	/** `undefined` stands for "not there". */
	function walk(was: unknown, a: unknown, b: unknown): unknown {
		if (same(a, b) || same(b, was)) return a;
		if (same(a, was)) return b;
		if (isObject(a) && isObject(b)) {
			// Two different things in one place, such as two videos, cannot be mixed.
			if (a.id !== b.id) return clash(a, b);
			const before = isObject(was) ? was : {};
			const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
			return Object.fromEntries(
				[...keys].flatMap((k) => {
					const value = walk(before[k], a[k], b[k]);
					return value === undefined ? [] : [[k, value]];
				})
			);
		}
		if (Array.isArray(a) && Array.isArray(b)) {
			const before = Array.isArray(was) ? was : [];
			if (hasIds(a) && hasIds(b) && hasIds(before)) {
				return byId(before as Obj[], a as Obj[], b as Obj[]);
			}
			// Fixed lists, such as the three attempts at a lift.
			if (a.length === b.length && a.length === before.length) {
				return a.map((v, i) => walk(before[i], v, b[i]));
			}
		}
		return clash(a, b);
	}

	function byId(was: Obj[], a: Obj[], b: Obj[]) {
		const index = (list: Obj[]) => new Map(list.map((v) => [v.id as string, v]));
		const [before, ours, other] = [index(was), index(a), index(b)];
		// The order of whoever rearranged; the other side's additions follow their neighbour.
		const reordered = same(
			a.map((v) => v.id).filter((id) => before.has(id as string)),
			was.map((v) => v.id).filter((id) => ours.has(id as string))
		);
		const [first, second] = reordered ? [b, a] : [a, b];
		const order = first.map((v) => v.id as string);
		second.forEach((v, i) => {
			const id = v.id as string;
			if (order.includes(id)) return;
			const after = i ? order.indexOf(second[i - 1].id as string) : -1;
			order.splice(i && after < 0 ? order.length : after + 1, 0, id);
		});
		return order.flatMap((id) => {
			const value = walk(before.get(id), ours.get(id), other.get(id));
			return value === undefined ? [] : [value];
		});
	}

	return { value: walk(base, mine, theirs), clashed };
}
