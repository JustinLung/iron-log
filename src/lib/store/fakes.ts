/** Stand-ins for the database, storage and browser behind the store. Only used by its tests. */
import { exerciseLibrary } from '../data/exercises.ts';
import { parseCache, serializeCache } from '../domain/sync/cache.ts';
import { changeKey, snapshot, type Change, type Snapshot } from '../domain/sync/sync.ts';
import type { Db } from '../domain/types.ts';
import type { Upload } from '../domain/video/uploads.ts';

const account = { id: 'me', name: 'Anna', role: 'athlete' as const };

type Cell = { athleteId: string; table: Change['table']; id: string; value: string };

export const world = {
	cells: new Map<string, Cell & { revision: number }>(),
	revision: 0,
	/** False while the database cannot be reached. */
	online: true,
	/** Set to have every write turned down with this Postgres code. */
	refuse: '',
	queue: new Map<string, { upload: Upload; file: Blob }>(),
	/** What the next uploads end in: a status, 0 for no answer, or nothing for success. */
	storage: undefined as number | undefined,
	/** Runs while a file is on its way. */
	duringUpload: (): void | Promise<void> => {},
	/** True while files cannot be deleted. */
	keepFiles: false,
	stored: new Set<string>(),
	/** The copy of the last read kept on this device. */
	copy: null as string | null,
	/** How often the database has been read. */
	reads: 0,
	/** True once the athlete has set up their profile. */
	hasProfile: true,
	/** The invite the account was created from. */
	signupInvite: null as string | null,
	/** Set to have the invite functions fail with this code. */
	inviteError: '',
	/** True once the athlete is connected to the coach. */
	connected: false,
	/** Invites used, in order. */
	joins: [] as string[],

	/** What deleting the account fails with, when it does. */
	deleteError: '',
	deleted: false,
	/** Starts over with one athlete holding this log. */
	seed(athleteId: string, log: Db) {
		this.cells.clear();
		this.queue.clear();
		this.stored.clear();
		this.copy = null;
		this.reads = 0;
		this.hasProfile = true;
		this.signupInvite = null;
		this.joins = [];
		this.inviteError = '';
		this.connected = false;
		this.deleteError = '';
		this.deleted = false;
		location.search = '';
		this.online = true;
		this.refuse = '';
		this.storage = undefined;
		this.keepFiles = false;
		this.duringUpload = () => {};
		for (const [key, cell] of snapshot([{ id: athleteId, log }])) {
			this.cells.set(key, { ...cell, revision: ++this.revision });
		}
	},
	/** An edit made on another device. */
	edit(key: string, change: (data: Record<string, unknown>) => void) {
		const cell = this.cells.get(key)!;
		const data = JSON.parse(cell.value);
		change(data);
		this.cells.set(key, { ...cell, value: JSON.stringify(data), revision: ++this.revision });
	},
	data: (key: string) => JSON.parse(world.cells.get(key)!.value)
};

function reach() {
	if (!world.online) throw new Error('unreachable');
}

export const has = { revisions: true, comments: true, seen: true };
export const readAccount = async () => (reach(), account);
export const readAthleteRows = async () => (world.hasProfile ? [{ profile_id: account.id }] : []);
export const signupInvite = async () => world.signupInvite;
export const forgetSignupInvite = async () => void (world.signupInvite = null);
export const noFunction = (error: unknown) => (error as { code?: string }).code === 'PGRST202';
function reachInvites() {
	reach();
	if (world.inviteError) throw Object.assign(new Error('Refused'), { code: world.inviteError });
}
export async function checkInvite() {
	reachInvites();
	return { coach: 'Coach', connected: world.connected };
}
export async function joinCoach(invite: string) {
	reachInvites();
	world.joins.push(invite);
	return 'Coach';
}
export async function readAthletes() {
	reach();
	world.reads++;
	const copy = serializeCache(account, world.cells as Snapshot);
	// No copy parses out of an empty database.
	const athletes = parseCache(copy, exerciseLibrary)?.athletes ?? [];
	return { athletes, unreadable: [] as string[], hidden: [] };
}
export async function readCurrent(change: Change) {
	reach();
	const cell = world.cells.get(changeKey(change));
	return { value: cell?.value ?? null, revision: cell?.revision ?? null };
}
export async function send(change: Change, revision?: number | null) {
	reach();
	if (world.refuse) throw Object.assign(new Error('Refused'), { code: world.refuse });
	const key = changeKey(change);
	const { athleteId, table, id, value, removed } = change;
	if (revision !== undefined && (world.cells.get(key)?.revision ?? null) !== revision) return false;
	if (removed) world.cells.delete(key);
	else world.cells.set(key, { athleteId, table, id, value, revision: ++world.revision });
	return true;
}
export const createOwnAthlete = async () => {};
export const renameAccount = async () => {};
export const ownAthleteId = async () => (reach(), 'anna');
export async function deleteOwnAccount() {
	reach();
	const code = world.deleteError || (world.stored.size ? '55000' : '');
	if (code) throw Object.assign(new Error('Refused'), { code });
	world.deleted = true;
}
export async function deleteAllVideos() {
	if (world.keepFiles) throw new Error('unreachable');
	world.stored.clear();
}

export const supabase = {
	auth: {
		getSession: async () => ({ data: { session: {} } }),
		signOut: async () => ({ error: null })
	}
};

export const readCopy = async () => world.copy;
export const writeCopy = async (text: string) => void (world.copy = text);
export const removeCopy = async () => void (world.copy = null);
export const syncSeen = async () => {};

export async function saveVideo(
	athleteId: string,
	id: string,
	_file: Blob,
	_onprogress: unknown,
	signal?: AbortSignal
) {
	await world.duringUpload();
	signal?.throwIfAborted();
	const status = world.storage;
	if (status === undefined) return void world.stored.add(`${athleteId}/${id}`);
	throw Object.assign(new Error('Upload failed'), {
		originalResponse: status ? { getStatus: () => status } : null
	});
}
export async function deleteVideos(athleteId: string, ids: string[]) {
	if (world.keepFiles) throw new Error('unreachable');
	for (const id of ids) world.stored.delete(`${athleteId}/${id}`);
}
export const videoUrl = async () => undefined;
export const localVideo = async () => undefined;
export const clearVideos = async () => {};

export const listUploads = async () => [...world.queue.values()].map((k) => k.upload);
export const uploadFile = async (id: string) => world.queue.get(id)?.file;
export const putUpload = async (upload: Upload, file: Blob) =>
	void world.queue.set(upload.id, { upload, file });
export const removeUpload = async (id: string) => void world.queue.delete(id);

const memory = new Map<string, string>();
Object.assign(globalThis, {
	localStorage: {
		getItem: (key: string) => memory.get(key) ?? null,
		setItem: (key: string, value: string) => void memory.set(key, value),
		removeItem: (key: string) => void memory.delete(key),
		clear: () => memory.clear()
	},
	document: { querySelector: () => null },
	location: { search: '', assign: () => {} }
});
Object.defineProperty(globalThis.navigator, 'onLine', { get: () => world.online });
