/** Videos waiting to be uploaded, kept with their files so that closing the page loses nothing. */
import { uploadSchema, type Upload } from '$lib/domain/video/uploads';

type Kept = { upload: Upload; file: Blob };
const STORE = 'uploads';

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		// Apart from the local mode's videos, which "Restore sample data" clears.
		const request = indexedDB.open('ironlog-uploads', 1);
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
			transaction.oncomplete = () => resolve(request.result);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		db.close();
	}
}

export async function listUploads(): Promise<Upload[]> {
	const kept = await run<Kept[]>('readonly', (s) => s.getAll() as IDBRequest<Kept[]>);
	return kept.flatMap((k) => uploadSchema.safeParse(k.upload).data ?? []);
}

export const uploadFile = async (id: string) =>
	(await run<Kept | undefined>('readonly', (s) => s.get(id) as IDBRequest<Kept | undefined>))?.file;

export const putUpload = (upload: Upload, file: Blob) =>
	run('readwrite', (s) => s.put({ upload, file }, upload.id));

export const removeUpload = (id: string) => run('readwrite', (s) => s.delete(id));
