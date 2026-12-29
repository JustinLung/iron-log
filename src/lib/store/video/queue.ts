/** Videos waiting to be uploaded, kept with their files so that closing the page loses nothing. */
import { uploadSchema, type Upload } from '#lib/domain/video/uploads.ts';
import { idbStore } from './idb';

type Kept = { upload: Upload; file: Blob };

// Apart from the local mode's videos, which "Restore sample data" clears.
const run = idbStore('ironlog-uploads', 'uploads');

export async function listUploads(): Promise<Upload[]> {
	const kept = await run<Kept[]>('readonly', (s) => s.getAll() as IDBRequest<Kept[]>);
	return kept.flatMap((k) => uploadSchema.safeParse(k.upload).data ?? []);
}

export const uploadFile = async (id: string) =>
	(await run<Kept | undefined>('readonly', (s) => s.get(id) as IDBRequest<Kept | undefined>))?.file;

export const putUpload = (upload: Upload, file: Blob) =>
	run('readwrite', (s) => s.put({ upload, file }, upload.id));

export const removeUpload = (id: string) => run('readwrite', (s) => s.delete(id));
