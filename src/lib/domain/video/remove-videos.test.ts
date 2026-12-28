import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	removeOrphanedVideos,
	type Client
} from '../../../../supabase/functions/remove-videos/remove.ts';

const ID = 'aaaaaaaa-0000-0000-0000-000000000000';

function fake(exists: boolean, files: number) {
	const left = Array.from({ length: files }, (_, i) => ({ name: `v${i}` }));
	const removed: string[] = [];
	const client: Client = {
		from: () => ({
			select: () => ({
				eq: () => ({
					maybeSingle: async () => ({ data: exists ? { id: ID } : null, error: null })
				})
			})
		}),
		storage: {
			from: () => ({
				list: async (_folder, { limit }) => ({ data: left.slice(0, limit), error: null }),
				remove: async (paths) => {
					removed.push(...paths);
					left.splice(0, paths.length);
					return { data: paths, error: null };
				}
			})
		}
	};
	return { client, removed };
}

test('a deleted athlete loses every video, past one page', async () => {
	const { client, removed } = fake(false, 230);
	assert.equal(await removeOrphanedVideos(client, ID), 230);
	assert.equal(removed.length, 230);
	assert.equal(removed[0], `${ID}/v0`);
});

test('nothing is removed for an athlete who exists, or for a name that is not an id', async () => {
	const { client, removed } = fake(true, 3);
	assert.equal(await removeOrphanedVideos(client, ID), 0);
	assert.equal(await removeOrphanedVideos(fake(false, 3).client, ''), 0);
	assert.equal(removed.length, 0);
});
