/**
 * Video files. With Supabase they go to the training-videos bucket under the athlete's id;
 * locally into IndexedDB, because localStorage holds only a few megabytes of text.
 */
import { supabase, supabaseKey, supabaseUrl } from '../supabase/supabase';

const STORE = 'videos';
const BUCKET = 'training-videos';

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open('ironlog', 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
	const db = await open();
	try {
		return await new Promise<T>((resolve, reject) => {
			const transaction = db.transaction(STORE, mode);
			const request = work(transaction.objectStore(STORE));
			// A write can still fail at commit, so only completion counts.
			transaction.oncomplete = () => resolve(request.result);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		db.close();
	}
}

/** Resumable, so a dropped gym connection does not start the file again. */
async function upload(
	path: string,
	file: Blob,
	onprogress: (fraction: number) => void,
	signal?: AbortSignal
) {
	// Loaded only when there is a video to send, to keep it out of every page load.
	const { Upload } = await import('tus-js-client');
	const project = new URL(supabaseUrl);
	// Supabase serves large uploads from a separate host.
	project.hostname = project.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co');
	return new Promise<void>((resolve, reject) => {
		const transfer = new Upload(file, {
			endpoint: new URL('/storage/v1/upload/resumable', project).href,
			retryDelays: [0, 3000, 5000, 10000, 20000],
			// The token can expire during a long upload, so it is read for every request.
			onBeforeRequest: async (request) => {
				const { data } = await supabase!.auth.getSession();
				request.setHeader('authorization', `Bearer ${data.session?.access_token}`);
				request.setHeader('apikey', supabaseKey);
			},
			uploadDataDuringCreation: true,
			removeFingerprintOnSuccess: true,
			// A file read back from the queue has no name to tell it apart by.
			fingerprint: async () => `ironlog:${path}`,
			metadata: { bucketName: BUCKET, objectName: path, contentType: file.type },
			// Supabase requires exactly this size.
			chunkSize: 6 * 1024 * 1024,
			onProgress: (sent, total) => onprogress(sent / total),
			onSuccess: () => resolve(),
			onError: reject
		});
		const cancel = () => {
			// Also asks the server to drop what it has; offline, that expires by itself.
			void transfer.abort(true).catch(() => {});
			reject(signal!.reason);
		};
		if (signal?.aborted) return reject(signal.reason);
		signal?.addEventListener('abort', cancel, { once: true });
		// Carries on where an earlier visit stopped.
		transfer
			.findPreviousUploads()
			.then(([previous]) => {
				if (signal?.aborted) return;
				if (previous) transfer.resumeFromPreviousUpload(previous);
				transfer.start();
			})
			.catch(reject);
	});
}

export async function saveVideo(
	athleteId: string,
	id: string,
	file: Blob,
	onprogress: (fraction: number) => void,
	signal?: AbortSignal
) {
	if (supabase) await upload(`${athleteId}/${id}`, file, onprogress, signal);
	else await run('readwrite', (s) => s.put(file, id));
}

/** A file kept in this browser, whether or not the app is signed in. */
export const localVideo = (id: string) =>
	run<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>);

/** An address a video element can play, or undefined if there is no file. */
export async function videoUrl(athleteId: string, id: string): Promise<string | undefined> {
	if (supabase) {
		// Signed because the bucket is private; long enough to watch and replay a set.
		const { data } = await supabase.storage
			.from(BUCKET)
			.createSignedUrl(`${athleteId}/${id}`, 3600);
		return data?.signedUrl;
	}
	const blob = await localVideo(id);
	return blob && URL.createObjectURL(blob);
}

export async function deleteVideos(athleteId: string, ids: string[]) {
	if (!ids.length) return;
	if (supabase) {
		const { error } = await supabase.storage
			.from(BUCKET)
			.remove(ids.map((i) => `${athleteId}/${i}`));
		if (error) throw error;
	} else for (const id of ids) await run('readwrite', (s) => s.delete(id));
}

/** Empties an athlete's folder, including files the log no longer names. Signed in only. */
export async function deleteAllVideos(athleteId: string) {
	const bucket = supabase!.storage.from(BUCKET);
	for (;;) {
		const { data, error } = await bucket.list(athleteId, { limit: 100 });
		if (error) throw error;
		if (!data.length) return;
		const removed = await bucket.remove(data.map((f) => `${athleteId}/${f.name}`));
		if (removed.error) throw removed.error;
		// Nothing gone would mean listing the same files for ever.
		if (!removed.data.length) throw new Error('The files could not be removed');
	}
}

export const clearVideos = () => run('readwrite', (s) => s.clear());
