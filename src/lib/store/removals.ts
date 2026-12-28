/** Video files that could not be deleted yet. Kept so that they are not left behind in storage. */
import { deleteVideos } from './videos';

const KEY = 'ironlog:removals:';

type Removal = { athleteId: string; id: string };

function read(account: string): Removal[] {
	try {
		const list: unknown = JSON.parse(localStorage.getItem(KEY + account) ?? '[]');
		return Array.isArray(list) ? list.filter((r) => r?.athleteId && r?.id) : [];
	} catch {
		return [];
	}
}

function write(account: string, list: Removal[]) {
	try {
		if (list.length) localStorage.setItem(KEY + account, JSON.stringify(list));
		else localStorage.removeItem(KEY + account);
	} catch {
		// Without storage the file stays behind, as it would have anyway.
	}
}

/** Drops the list, for an account that is gone. */
export const forgetRemovals = (account: string) => write(account, []);

/** Deletes what is waiting, keeping whatever still cannot go. */
export async function retryRemovals(account: string) {
	for (const { athleteId, id } of read(account)) {
		try {
			await deleteVideos(athleteId, [id]);
			write(
				account,
				read(account).filter((r) => r.id !== id)
			);
		} catch {
			// Tried again at the next sync.
		}
	}
}

export async function removeFiles(account: string, athleteId: string, ids: string[]) {
	if (!ids.length) return;
	write(account, [...read(account), ...ids.map((id) => ({ athleteId, id }))]);
	await retryRemovals(account);
}
