// The store with a fake database behind it: how edits are sent, merged, kept and asked about.
import './harness.ts';
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseLibrary } from '../data/exercises.ts';
import { emptyLog } from '../domain/workspace.ts';
import type { Db } from '../domain/types.ts';
import { world } from './fakes.ts';

const ATHLETE = 'anna';
const RECORD = `${ATHLETE}/records/r1`;
const SESSION = `${ATHLETE}/sessions/s1`;

function log(): Db {
	const athlete = {
		name: 'Anna',
		sex: 'female' as const,
		weightClass: '63',
		bodyweight: 62,
		trainingMax: { squat: 100, bench: 60, deadlift: 120 }
	};
	const set = { type: 'working', targetReps: 5, targetWeight: 80, targetRpe: null } as const;
	const db = emptyLog(athlete, exerciseLibrary);
	db.records.push({
		id: 'r1',
		exerciseId: 'comp-squat',
		kind: 'gym',
		weight: 100,
		reps: 1,
		date: '2026-01-01',
		videoUrl: ''
	});
	db.sessions.push({
		id: 's1',
		dayId: null,
		name: 'Squat',
		week: '',
		date: '2026-01-01',
		status: 'completed',
		startedAt: null,
		durationMin: 60,
		notes: '',
		exercises: [
			{
				id: 'e1',
				exerciseId: 'comp-squat',
				restSec: 180,
				tempo: '',
				coachNotes: '',
				notes: '',
				sets: [{ ...set, id: 'set1', weight: 80, reps: 5, rpe: null, status: 'done' }]
			}
		]
	});
	return db;
}

let copies = 0;
/** A store of its own, not loaded yet. */
const fresh = async () =>
	((await import(`./db.svelte.ts?${++copies}`)) as typeof import('./db.svelte.ts')).store;
/** A store of its own, loaded from the fake database. */
async function open() {
	world.seed(ATHLETE, log());
	localStorage.clear();
	const store = await fresh();
	await store.loadRemote();
	await store.uploads.run();
	return store;
}
const settled = () => new Promise((done) => setImmediate(done));

// The store schedules retries, which the tests run by hand.
beforeEach(() => void mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

test('an edit reaches the database', async () => {
	const store = await open();
	store.db.records[0].weight = 105;
	await store.save();
	assert.equal(world.data(RECORD).weight, 105);
	assert.equal(store.unsaved, false);
});

test('edits to different parts of one item are combined', async () => {
	const store = await open();
	world.edit(RECORD, (r) => (r.date = '2026-02-02'));
	store.db.records[0].weight = 105;
	await store.save();
	assert.deepEqual([world.data(RECORD).weight, world.data(RECORD).date], [105, '2026-02-02']);
	assert.equal(store.db.records[0].date, '2026-02-02');
	assert.deepEqual(store.conflicts, []);
});

for (const [choice, expected] of [
	['keepMine', 105],
	['useTheirs', 110]
] as const) {
	test(`the same field edited twice is asked about, and ${choice} settles it`, async () => {
		const store = await open();
		world.edit(RECORD, (r) => (r.weight = 110));
		store.db.records[0].weight = 105;
		await store.save();
		assert.equal(store.conflicts.length, 1);
		assert.equal(world.data(RECORD).weight, 110);

		store[choice](store.conflicts[0]);
		await store.save();
		assert.deepEqual(store.conflicts, []);
		assert.equal(world.data(RECORD).weight, expected);
		assert.equal(store.db.records[0].weight, expected);
	});
}

test('an edit made offline is kept on the device and sent later', async () => {
	const store = await open();
	world.online = false;
	store.db.records[0].weight = 105;
	await store.save();
	assert.match(store.error, /not saved yet/);
	assert.match(localStorage.getItem('ironlog:outbox:me')!, /105/);

	world.online = true;
	await store.save();
	assert.equal(world.data(RECORD).weight, 105);
	assert.equal(localStorage.getItem('ironlog:outbox:me'), null);
	assert.equal(store.error, '');
});

test('a refused change can be discarded', async () => {
	const store = await open();
	world.refuse = '42501';
	store.db.records[0].weight = 105;
	await store.save();
	assert.equal(store.refused.length, 1);
	store.discardRefused();
	await settled();
	assert.equal(store.db.records[0].weight, 100);
	assert.equal(store.unsaved, false);
});

const SET = { kind: 'set', sessionId: 's1', setId: 'set1' } as const;
const clip = () => new Blob(['x'], { type: 'video/mp4' });

test('a video waits while offline, and goes on its set once it has arrived', async () => {
	const store = await open();
	world.storage = 0;
	await store.addVideo(ATHLETE, SET, clip(), { name: 'squat.mp4' });
	await store.uploads.run();
	assert.equal(store.uploads.list.length, 1);
	assert.equal(store.db.sessions[0].exercises[0].sets[0].video, undefined);
	await store.signOut();
	assert.match(store.error, /waiting to upload/);

	world.storage = undefined;
	await store.uploads.run();
	await store.save();
	assert.equal(store.uploads.list.length, 0);
	assert.equal(world.queue.size, 0);
	const { video } = world.data(SESSION).exercises[0].sets[0];
	assert.equal(video.name, 'squat.mp4');
	assert.ok(world.stored.has(`${ATHLETE}/${video.id}`));
});

test('a video that is refused stays, saying why, until discarded', async () => {
	const store = await open();
	world.storage = 413;
	await store.addVideo(ATHLETE, SET, clip());
	await store.uploads.run();
	assert.match(store.uploads.list[0].problem!, /50 MB/);
	await store.uploads.discard(store.uploads.list[0].id);
	assert.equal(world.queue.size, 0);
});

test('a video whose item has gone is kept rather than attached or deleted', async () => {
	const store = await open();
	await store.addVideo(ATHLETE, { kind: 'record', recordId: 'gone' }, clip());
	await store.uploads.run();
	assert.match(store.uploads.list[0].problem!, /not in the log/);
	assert.equal(world.queue.size, 1);
});

test('a video discarded while it is on its way is not attached', async () => {
	const store = await open();
	world.duringUpload = () => world.queue.clear();
	await store.addVideo(ATHLETE, SET, clip());
	await store.uploads.run();
	assert.equal(store.db.sessions[0].exercises[0].sets[0].video, undefined);
	assert.equal(world.stored.size, 0);
});

test('cancelling stops the transfer under way, and the next video still goes', async () => {
	const store = await open();
	world.duringUpload = async () => {
		world.duringUpload = () => {};
		await store.uploads.discard(store.uploads.list[0].id);
	};
	await store.addVideo(ATHLETE, SET, clip());
	await store.addVideo(ATHLETE, { kind: 'record', recordId: 'r1' }, clip());
	await store.uploads.run();
	assert.equal(store.uploads.list.length, 0);
	assert.equal(world.stored.size, 1);
	assert.equal(store.db.sessions[0].exercises[0].sets[0].video, undefined);
	assert.ok(store.db.records[0].video);
});

test('a file that cannot be deleted now is deleted later', async () => {
	const store = await open();
	world.stored.add(`${ATHLETE}/old`);
	world.keepFiles = true;
	await store.removeVideos(ATHLETE, ['old']);
	assert.equal(world.stored.size, 1);

	world.keepFiles = false;
	await store.loadRemote();
	await store.uploads.run();
	await settled();
	assert.equal(world.stored.size, 0);
	assert.equal(localStorage.getItem('ironlog:removals:me'), null);
});

test('the copy on this device is shown first, then caught up', async () => {
	await open();
	world.edit(RECORD, (r) => (r.weight = 110));
	const store = await fresh();
	const loaded = store.loadRemote();
	await Promise.resolve();
	await Promise.resolve();
	assert.equal(store.ready, true);
	assert.equal(store.db.records[0].weight, 100);
	assert.equal(store.offline, false);

	await loaded;
	assert.equal(store.db.records[0].weight, 110);
});

test('the copy stays, saying so, while the database cannot be reached', async () => {
	await open();
	world.online = false;
	const store = await fresh();
	await store.loadRemote();
	assert.equal(store.ready, true);
	assert.equal(store.offline, true);

	world.online = true;
	await store.refresh();
	assert.equal(store.offline, false);
});

test('a read soon after another is skipped', async () => {
	mock.timers.reset();
	mock.timers.enable({ apis: ['setTimeout', 'Date'] });
	const store = await open();
	await store.refresh();
	assert.equal(world.reads, 1);
	await store.refresh({ force: true });
	assert.equal(world.reads, 2);
	mock.timers.tick(30_000);
	await store.refresh();
	assert.equal(world.reads, 3);
});

test('a refresh says how it ended, and a second one shares it', async () => {
	const store = await open();
	const both = [store.refresh({ force: true }), store.refresh({ force: true })];
	assert.deepEqual(await Promise.all(both), ['read', 'read']);
	// Opening was the first.
	assert.equal(world.reads, 2);

	world.online = false;
	assert.equal(await store.refresh({ force: true }), 'failed');
});

test('a refresh during a full read waits for that one', async () => {
	await open();
	world.edit(RECORD, (r) => (r.weight = 110));
	const store = await fresh();
	const loaded = store.loadRemote();
	await Promise.resolve();
	await Promise.resolve();
	assert.equal(store.ready, true);
	assert.equal(await store.refresh({ force: true }), 'read');
	assert.equal(store.db.records[0].weight, 110);
	await loaded;
});

test('athletes that have gone are not brought back by the copy', async () => {
	await open();
	world.cells.clear();
	const store = await fresh();
	await store.loadRemote();
	assert.equal(store.ready, false);
	assert.equal(world.copy, null);
});

const INVITE = '3f2b8c1e-9d4a-4e6f-8a2b-1c5d7e9f0a3b';
const OTHER = '7a1c9e2d-4b6f-4c8a-9e0d-2f4a6c8e0b1d';

/** A store opened through an invite link. */
async function arrive(before: () => void) {
	world.seed(ATHLETE, log());
	localStorage.clear();
	before();
	const store = await fresh();
	await store.loadRemote();
	return store;
}

test('an invite link asks before connecting, once', async () => {
	const store = await arrive(() => (location.search = `?invite=${INVITE}`));
	assert.equal(store.invitation!.coach, 'Coach');
	assert.deepEqual(world.joins, []);
	await store.acceptInvite();
	assert.match(store.notice, /connected to Coach/);
	// Reading again must not ask about a coach who has been removed in the meantime.
	await store.loadRemote();
	assert.equal(store.invitation, null);
	assert.deepEqual(world.joins, [INVITE]);
});

test('a declined invite is not asked about again', async () => {
	const store = await arrive(() => (world.signupInvite = INVITE));
	store.declineInvite();
	await store.loadRemote();
	assert.equal(store.invitation, null);
	assert.equal(world.signupInvite, null);
	assert.deepEqual(world.joins, []);
});

test('an invite kept with a new account is asked about after the email is confirmed', async () => {
	const store = await arrive(() => (world.signupInvite = INVITE));
	await store.acceptInvite();
	assert.deepEqual(world.joins, [INVITE]);
	assert.equal(world.signupInvite, null);
});

test('a newer link is asked about before the one the account was created from', async () => {
	const store = await arrive(() => {
		world.signupInvite = INVITE;
		location.search = `?invite=${OTHER}`;
	});
	assert.equal(store.invitation!.token, OTHER);
	await store.acceptInvite();
	await store.loadRemote();
	assert.equal(store.invitation!.token, INVITE);
});

test('an invite that could not be looked up survives a reload and is tried again', async () => {
	const store = await arrive(() => {
		world.inviteError = '57014';
		location.search = `?invite=${INVITE}`;
	});
	assert.equal(store.invitation, null);
	assert.match(store.notice, /Try again later/);
	world.inviteError = '';
	location.search = '';
	const reloaded = await fresh();
	await reloaded.loadRemote();
	assert.equal(reloaded.invitation!.token, INVITE);
});

test('refreshing asks about an invite that failed before', async () => {
	const store = await arrive(() => {
		world.inviteError = '57014';
		location.search = `?invite=${INVITE}`;
	});
	world.inviteError = '';
	await store.refresh({ force: true });
	assert.equal(store.invitation!.token, INVITE);
});

test('an invite from a coach already connected asks nothing', async () => {
	const store = await arrive(() => {
		world.connected = true;
		location.search = `?invite=${INVITE}`;
	});
	assert.equal(store.invitation, null);
	assert.match(store.notice, /already connected/);
});

test('an invite waits for the athlete to set up their profile', async () => {
	const store = await arrive(() => {
		world.hasProfile = false;
		location.search = `?invite=${INVITE}`;
	});
	assert.equal(store.invitation, null);
	world.hasProfile = true;
	await store.loadRemote();
	assert.equal(store.invitation!.token, INVITE);
});

test('a damaged link is reported without asking the database', async () => {
	const store = await arrive(() => {
		world.inviteError = 'asked';
		location.search = '?invite=3f2b8c1e';
	});
	assert.match(store.notice, /does not work/);
});

test('deleting the account removes its videos and what this device kept', async () => {
	const store = await open();
	world.stored.add(`${ATHLETE}/clip`);
	localStorage.setItem('ironlog:outbox:me', '[]');
	await store.deleteAccount();
	assert.equal(world.deleted, true);
	assert.equal(world.stored.size, 0);
	assert.equal(world.copy, null);
	assert.equal(localStorage.getItem('ironlog:outbox:me'), null);
});

test('an account that cannot be deleted keeps its videos', async () => {
	const store = await open();
	world.stored.add(`${ATHLETE}/clip`);
	world.deleteError = 'PGRST202';
	await assert.rejects(store.deleteAccount());
	assert.equal(world.stored.size, 1);
	assert.equal(store.ready, true);
});
