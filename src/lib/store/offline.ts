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

export const writeCopy = (text: string) =>
	inTurn(async () => {
		try {
			await (await caches.open(NAME)).put(KEY, new Response(text));
		} catch {
			// An old copy would be worse than none: saving over it could undo newer work.
			await caches.delete(NAME).catch(() => {});
		}
	}).catch(() => {});

export const readCopy = () =>
	inTurn(async () => (await (await caches.match(KEY, { cacheName: NAME }))?.text()) ?? null).catch(
		() => null
	);

export const removeCopy = () => inTurn(() => caches.delete(NAME)).catch(() => {});
