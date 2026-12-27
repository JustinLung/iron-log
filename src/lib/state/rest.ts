/** The running rest timer, kept on this device like other view state. */
const KEY = 'ironlog:rest';
/** A rest that ended longer ago than this is of no use to anyone. */
const STALE = 10 * 60_000;

function stored(): { id: string; endsAt: number } | undefined {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined;
	} catch {
		return undefined;
	}
}

export function readRest(sessionId: string) {
	const rest = stored();
	return rest?.id === sessionId && rest.endsAt > Date.now() - STALE ? rest.endsAt : 0;
}

/** Clearing leaves another workout's rest alone. */
export function writeRest(sessionId: string, endsAt: number) {
	if (endsAt) localStorage.setItem(KEY, JSON.stringify({ id: sessionId, endsAt }));
	else if (stored()?.id === sessionId) localStorage.removeItem(KEY);
}
