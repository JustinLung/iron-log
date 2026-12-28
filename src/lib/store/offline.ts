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

/** A table's rows as the database sent them, so that the next visit downloads only what changed. */
export const writeRows = (table: string, text: string) => put(`/rows/${table}`, text);
export const readRows = (table: string) => get(`/rows/${table}`);

/** Removes the log and the rows. */
export const removeCopy = () => inTurn(() => caches.delete(NAME)).catch(() => {});
