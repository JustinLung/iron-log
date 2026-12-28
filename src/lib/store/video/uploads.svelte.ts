/** Sends queued videos, one at a time, and puts each on its item once the file has arrived. */
import {
	holderOf,
	sameTarget,
	uploadFailure,
	type Target,
	type Upload
} from '$lib/domain/video/uploads';
import type { Db, SetVideo } from '$lib/domain/types';
import { listUploads, putUpload, removeUpload, uploadFile } from './queue';
import { deleteVideos, saveVideo } from './videos';

/** How long to wait before trying again what did not get through. */
const RETRY_MS = 30_000;

export type Host = {
	accountId(): string | undefined;
	/** An athlete's log, once it has been read. */
	log(athleteId: string): Db | undefined;
	/** Saves the log after a video was put in it. */
	save(): void;
};

export class Uploads {
	/** This account's queue. */
	list = $state.raw<Upload[]>([]);
	/** How far along each upload is, from 0 to 1. */
	progress = $state<Record<string, number>>({});

	private running: Promise<void> | undefined;
	private again = false;
	private retry: ReturnType<typeof setTimeout> | undefined;
	/** The transfer this tab has under way, there being one at a time. */
	private current: { id: string; abort: AbortController } | undefined;

	private host: Host;
	constructor(host: Host) {
		this.host = host;
	}

	find(athleteId: string, target: Target) {
		return this.list.find((u) => u.athleteId === athleteId && sameTarget(u.target, target));
	}

	/** Reads the queue this device kept. */
	async load() {
		const account = this.host.accountId();
		try {
			this.list = (await listUploads()).filter((u) => u.accountId === account);
		} catch {
			// Without IndexedDB nothing was ever queued.
		}
	}

	/** Throws when the device cannot keep the file. */
	async add(athleteId: string, target: Target, video: SetVideo, file: Blob) {
		const accountId = this.host.accountId()!;
		const upload: Upload = { id: video.id, accountId, athleteId, target, video };
		await putUpload(upload, file);
		this.list = [...this.list, upload];
		void this.run();
	}

	async discard(id: string) {
		await removeUpload(id);
		this.list = this.list.filter((u) => u.id !== id);
		if (this.current?.id === id) this.current.abort.abort();
	}

	/** For items being deleted, whose videos have nowhere to go. */
	async discardWhere(gone: (target: Target) => boolean) {
		for (const upload of this.list.filter((u) => gone(u.target))) await this.discard(upload.id);
	}

	run(): Promise<void> {
		// Something added while a round is under way goes in another.
		this.again = true;
		this.running ??= (async () => {
			clearTimeout(this.retry);
			while (this.again) {
				this.again = false;
				await this.inOneTab(() => this.round());
			}
			if (this.list.some((u) => !u.problem)) {
				this.retry = setTimeout(() => this.run(), RETRY_MS);
			}
		})().finally(() => (this.running = undefined));
		return this.running;
	}

	/** Two tabs sending the same file would get in each other's way. */
	private async inOneTab(work: () => Promise<void>) {
		if (!globalThis.navigator?.locks) return work();
		await navigator.locks.request('ironlog-uploads', async () => {
			// Another tab may have sent some while this one waited.
			await this.load();
			await work();
		});
	}

	private async round() {
		for (const upload of this.list) {
			if (upload.problem || !this.list.includes(upload)) continue;
			try {
				if (!(await this.send(upload))) return;
			} catch {
				// This one is left for the next round; the others may still go.
			}
		}
	}

	/** False when the rest would not get through either. */
	private async send(upload: Upload) {
		const { id, athleteId, target } = upload;
		const file = await uploadFile(id);
		if (!file) return (await this.discard(id), true);
		const abort = new AbortController();
		this.current = { id, abort };
		try {
			await saveVideo(athleteId, id, file, (f) => (this.progress[id] = f), abort.signal);
		} catch (error) {
			// Cancelled. The last part may have arrived all the same.
			if (abort.signal.aborted) return (await deleteVideos(athleteId, [id]), true);
			const status = (
				error as { originalResponse?: { getStatus(): number } | null }
			).originalResponse?.getStatus();
			const failure = uploadFailure(status);
			if (failure === 'retry') return !!status;
			if (failure !== 'done') {
				const hint =
					target.kind === 'exercise' && status !== 413
						? ' A coach needs migration 0004 for exercise videos.'
						: '';
				await this.fail(upload, file, failure.problem + hint);
				return true;
			}
		} finally {
			delete this.progress[id];
			this.current = undefined;
		}
		// Discarded while it was on its way, here or in another tab.
		if (!(await uploadFile(id))) {
			await deleteVideos(athleteId, [id]);
			return true;
		}
		const holder = this.host.log(athleteId) && holderOf(this.host.log(athleteId)!, target);
		if (!holder || (holder.video && holder.video.id !== id)) {
			// Kept rather than deleted: another tab may hold the item and not have sent it yet.
			const why = holder ? 'already has another video' : 'is not in the log any more';
			await this.fail(upload, file, `What this video was added to ${why}.`);
			return true;
		}
		holder.video = upload.video;
		this.host.save();
		await this.discard(id);
		return true;
	}

	private async fail(upload: Upload, file: Blob, problem: string) {
		const failed = { ...upload, problem };
		await putUpload(failed, file);
		this.list = this.list.map((u) => (u.id === upload.id ? failed : u));
	}
}
