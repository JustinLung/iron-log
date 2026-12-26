/**
 * What has been opened: kept on this device like other view state, and with an account also saved
 * to it, so that a notification read on one device is read on the others.
 */
import { readSeen, writeSeen } from '$lib/store/remote';
import { supabase } from '$lib/store/supabase';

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

export function markSeen(key: string, signature: string) {
	const stored = read();
	if (stored[key] !== signature) {
		stored[key] = signature;
		store(stored);
		if (supabase) {
			unsent[key] = signature;
			// Tried again at the next sync.
			send().catch(() => {});
		}
	}
	if (seen[key] !== signature) seen = { ...stored, [key]: signature };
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
