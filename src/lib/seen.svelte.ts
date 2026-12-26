/** Which sessions the coach has opened, kept on this device like other view state. */
const KEY = 'ironlog:seen';

function read(): Record<string, string> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
	} catch {
		return {};
	}
}

let seen = $state.raw<Record<string, string>>(read());

export const seenSessions = () => seen;

export function markSeen(key: string, signature: string) {
	const stored = read();
	if (stored[key] !== signature) {
		stored[key] = signature;
		try {
			localStorage.setItem(KEY, JSON.stringify(stored));
		} catch {
			// Without storage it is only remembered until the page closes.
		}
	}
	if (seen[key] !== signature) seen = { ...stored, [key]: signature };
}
