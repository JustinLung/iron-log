/**
 * What has been opened: kept on this device like other view state, and with an account also saved
 * to it, so that a notification read on one device is read on the others.
 */
import { readSeen, writeSeen } from '#lib/store/supabase/remote.ts';
import { supabase } from '#lib/store/supabase/supabase.ts';

const KEY = 'ironlog:seen';

function read(): Record<string, string> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
	} catch {
		return {};
	}
}

function store(values: Record<string, string>) {
	try {
		localStorage.setItem(KEY, JSON.stringify(values));
	} catch {
		// Without storage it is only remembered until the page closes.
	}
}

let seen = $state.raw<Record<string, string>>(read());
/** Marked here and not yet saved to the account. */
const unsent: Record<string, string> = {};

export const seenSessions = () => seen;

async function send() {
	const entries = { ...unsent };
	await writeSeen(entries);
	for (const [key, value] of Object.entries(entries)) {
		if (unsent[key] === value) delete unsent[key];
	}
}

/** Signatures by key, saved to the account in one write. */
export function markSeen(entries: Record<string, string>) {
	const stored = read();
	const changed = Object.fromEntries(
		Object.entries(entries).filter(([key, value]) => stored[key] !== value)
	);
	if (Object.keys(changed).length) {
		Object.assign(stored, changed);
		store(stored);
		if (supabase) {
			Object.assign(unsent, changed);
			// Tried again at the next sync.
			send().catch(() => {});
		}
	}
	if (Object.entries(entries).some(([key, value]) => seen[key] !== value)) {
		seen = { ...stored, ...entries };
	}
}

/** Brings this device and the account up to date with each other, for the athletes shown. */
export async function syncSeen(athleteIds: Set<string>) {
	if (!supabase) return;
	try {
		await send();
		const account = await readSeen();
		const local = read();
		const merged = { ...local, ...account };
		store(merged);
		seen = merged;
		// Opened here before there was anywhere to save it.
		const missing = Object.entries(local).filter(
			([key]) => !(key in account) && key.split('/').some((part) => athleteIds.has(part))
		);
		await writeSeen(Object.fromEntries(missing));
	} catch {
		// What this device knows stays in use; the next sync tries again.
	}
}
