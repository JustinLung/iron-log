/**
 * Where the last read is kept: the browser's Cache storage, as localStorage is too small for a
 * coach's athletes and also holds the changes waiting to be sent.
 */
const NAME = 'ironlog-log';
const KEY = '/last-read';

let queue: Promise<unknown> = Promise.resolve();
/** One at a time, so that an older copy never lands on top of a newer one. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
	const result = queue.then(work);
	queue = result.catch(() => {});
	return result;
}

const put = (key: string, text: string) =>
	inTurn(async () => {
		try {
			await (await caches.open(NAME)).put(key, new Response(text));
		} catch {
			// An old copy would be worse than none: saving over it could undo newer work.
			await caches.delete(NAME).catch(() => {});
		}
	}).catch(() => {});

const get = (key: string) =>
	inTurn(async () => (await (await caches.match(key, { cacheName: NAME }))?.text()) ?? null).catch(
		() => null
	);

export const writeCopy = (text: string) => put(KEY, text);
export const readCopy = () => get(KEY);

/** An athlete's rows as the database sent them, so that the next visit reads only what changed. */
export const writeRows = (athleteId: string, text: string) => put(`/rows/${athleteId}`, text);
export const readRows = (athleteId: string) => get(`/rows/${athleteId}`);

/** Drops the rows of athletes who are no longer read, such as one who has disconnected. */
export const keepRows = (athleteIds: string[]) =>
	inTurn(async () => {
		const cache = await caches.open(NAME);
		const wanted = new Set(athleteIds.map((id) => `/rows/${id}`));
		for (const request of await cache.keys()) {
			const { pathname } = new URL(request.url);
			if (pathname.startsWith('/rows/') && !wanted.has(pathname)) await cache.delete(request);
		}
	}).catch(() => {});

/** Removes the log and the rows. */
export const removeCopy = () => inTurn(() => caches.delete(NAME)).catch(() => {});
