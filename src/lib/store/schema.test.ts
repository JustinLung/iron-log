// Runs the migration in an in-process Postgres with stand-ins for what Supabase provides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SUPABASE = `
	create role anon; create role authenticated; create role service_role bypassrls;
	create schema auth;
	create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
	create function auth.uid() returns uuid language sql stable as
		$$ select nullif(current_setting('test.uid', true), '')::uuid $$;
	create schema storage;
	create table storage.buckets (id text primary key, name text, public boolean,
		file_size_limit bigint, allowed_mime_types text[]);
	create table storage.objects (bucket_id text, name text);
	alter table storage.objects enable row level security;
	create function storage.foldername(name text) returns text[] language sql immutable as
		$$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
	grant usage on schema auth, storage, public to anon, authenticated, service_role;
	grant execute on function auth.uid() to anon, authenticated;
	grant select, insert, delete on storage.objects to authenticated;
`;

const [COACH, ANNA, BO] = ['c', 'a', 'b'].map((c) => `${c.repeat(8)}-0000-0000-0000-000000000000`);

const read = (file: string) =>
	readFileSync(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8');

test('row level security keeps the coach and athlete rules', async () => {
	const db = new PGlite();
	await db.exec(SUPABASE);
	for (const file of [
		'0001_init.sql',
		'0002_velocity_tracking.sql',
		'0003_revisions_comments_seen.sql',
		'0004_coach_exercise_videos.sql',
		'0005_video_cleanup_access.sql'
	]) {
		await db.exec(read(file));
	}
	for (const [id, email] of [
		[COACH, 'coach@x.test'],
		[ANNA, 'anna@x.test'],
		[BO, 'bo@x.test']
	]) {
		await db.query(`insert into auth.users values ($1, $2, '{"name": "N"}')`, [id, email]);
	}
	await db.query('update profiles set is_coach = true where id = $1', [COACH]);

	async function as(user: string) {
		await db.exec(`reset role; set test.uid = '${user}'; set role authenticated`);
	}
	const rows = async (sql: string) => (await db.query<Record<string, string>>(sql)).rows;
	const changed = async (sql: string) => (await db.query(sql)).affectedRows ?? 0;
	const refused = (sql: string) => assert.rejects(db.query(sql), /row-level|permission|only|coach/);

	await as(ANNA);
	await db.query(
		`insert into athletes (profile, training_max, velocity_tracking) values ('{}', '{"squat": 300}', true)`
	);
	const [anna] = await rows('select id, training_max, velocity_tracking from athletes');
	assert.equal(anna.velocity_tracking as unknown as boolean, false);
	assert.equal((anna.training_max as unknown as { squat: number }).squat, 0);
	const item = (table: string, id: string, data = {}) =>
		`insert into ${table} (athlete_id, id, data) values ('${anna.id}', '${id}', '${JSON.stringify({ id, ...data })}')`;

	await db.query(item('sessions', 's1'));
	await db.query(item('custom_exercises', 'mine'));
	await refused(item('programs', 'p1'));
	await refused(`update athletes set training_max = '{"squat": 200}'`);
	await refused(`update athletes set velocity_tracking = true`);
	await refused(`update profiles set is_coach = true`);
	await db.query(`insert into storage.objects values ('training-videos', '${anna.id}/v1')`);

	// An invitation shows the coach nothing until accepted.
	await db.query(`select invite_coach('COACH@x.test')`);
	await as(COACH);
	assert.equal((await rows('select * from sessions')).length, 0);
	assert.equal((await rows('select * from storage.objects')).length, 0);
	assert.equal((await rows(`select * from profiles where id = '${ANNA}'`)).length, 1);
	assert.equal((await rows('select * from pending_invites()')).length, 1);
	assert.equal(await changed('update coach_athletes set accepted_at = now()'), 1);

	assert.equal((await rows('select * from sessions')).length, 1);
	assert.equal((await rows('select * from storage.objects')).length, 1);
	await db.query(item('programs', 'p1', { days: [{ exerciseId: 'mine' }] }));
	await db.query(`update athletes set training_max = '{"squat": 200}'`);
	await db.query(`update athletes set velocity_tracking = true`);
	await refused(`update athletes set profile = '{"name": "x"}'`);
	await refused(item('sessions', 's2'));
	assert.equal(await changed(`delete from sessions`), 0);
	await refused(`insert into storage.objects values ('training-videos', '${anna.id}/v2')`);
	// Only exercise videos are the coach's to add and remove.
	await db.query(`insert into storage.objects values ('training-videos', '${anna.id}/exercise-1')`);
	assert.equal(await changed(`delete from storage.objects where name like '%/v1'`), 0);
	assert.equal(await changed(`delete from storage.objects where name like '%/exercise-1'`), 1);

	await as(ANNA);
	// Programmed by the coach, so no longer hers to change.
	assert.equal(await changed(`delete from custom_exercises`), 0);
	assert.equal(await changed(`delete from programs`), 0);

	await as(BO);
	for (const table of ['athletes', 'sessions', 'programs', 'storage.objects']) {
		assert.equal((await rows(`select * from ${table}`)).length, 0, table);
	}
	await refused(`insert into storage.objects values ('training-videos', '${anna.id}/v3')`);
	await refused(item('sessions', 's3'));

	// Comments: each side writes under its own name, and the athlete can clear a thread.
	const say = (id: string, author: string) => item('comments', id, { author });
	await as(COACH);
	await db.query(say('c1', 'coach'));
	await refused(say('c2', 'athlete'));
	await as(ANNA);
	await db.query(say('c3', 'athlete'));
	await refused(say('c4', 'coach'));
	assert.equal(
		await changed(`update comments set data = data || '{"text": "x"}' where id = 'c1'`),
		0
	);
	assert.equal(await changed(`delete from comments where id = 'c1'`), 1);
	await as(COACH);
	assert.equal(await changed(`delete from comments where id = 'c3'`), 0);

	// Authors are recorded from here on. Older coach comments have none, as any coach may have
	// written them.
	await db.query(say('old-coach', 'coach'));
	await as(ANNA);
	await db.query(say('old-athlete', 'athlete'));
	await db.exec(`reset role; set test.uid = ''`);
	await db.exec(read('0007_comment_authors.sql'));
	const authorOf = async (id: string) =>
		(await rows(`select data ->> 'authorId' as author from comments where id = '${id}'`))[0].author;
	assert.equal(await authorOf('old-athlete'), ANNA);
	assert.equal(await authorOf('old-coach'), null);

	// A second coach of the same athlete.
	const OTHER = 'dddddddd-0000-0000-0000-000000000000';
	await db.query(`insert into auth.users values ($1, 'other@x.test', '{}')`, [OTHER]);
	await db.query('update profiles set is_coach = true where id = $1', [OTHER]);
	await db.query(
		`insert into coach_athletes (coach_id, athlete_id, accepted_at) values ($1, $2, now())`,
		[OTHER, anna.id]
	);
	const claim = (id: string, authorId: string) =>
		item('comments', id, { author: 'coach', authorId });
	await as(COACH);
	await db.query(claim('mine', OTHER));
	assert.equal(await authorOf('mine'), COACH);
	await db.query(
		claim('mine', OTHER) + ` on conflict (athlete_id, id) do update set data = excluded.data`
	);
	assert.equal(await authorOf('mine'), COACH);

	await as(OTHER);
	for (const id of ['mine', 'old-coach']) {
		assert.equal(
			await changed(`update comments set data = data || '{"text": "x"}' where id = '${id}'`),
			0
		);
		assert.equal(await changed(`delete from comments where id = '${id}'`), 0);
	}
	await refused(
		claim('mine', OTHER) + ` on conflict (athlete_id, id) do update set data = excluded.data`
	);

	await as(COACH);
	await db.query(`update comments set data = data || '{"authorId": "${OTHER}"}' where id = 'mine'`);
	assert.equal(await authorOf('mine'), COACH);
	assert.equal(await changed(`delete from comments where id = 'mine'`), 1);

	// The athlete can still remove any of them.
	await as(ANNA);
	assert.equal(await changed(`delete from comments where id = 'old-coach'`), 1);
	await db.exec(`reset role; set test.uid = '${OTHER}'`);
	await db.query('delete from coach_athletes where coach_id = $1', [OTHER]);

	// Every write gets a new revision, and a write aimed at an old one changes nothing.
	await as(ANNA);
	const revision = async () => (await rows(`select revision from sessions where id = 's1'`))[0];
	const before = (await revision()).revision;
	const edit = `update sessions set data = data || '{"notes": "n"}' where id = 's1' and revision = ${before}`;
	assert.equal(await changed(edit), 1);
	assert.notEqual((await revision()).revision, before);
	assert.equal(await changed(edit), 0);

	// What has been opened is each profile's own.
	await db.query(`insert into seen (key, signature) values ('k', 's')`);
	await as(COACH);
	assert.equal((await rows('select * from seen')).length, 0);
	await refused(`insert into seen (profile_id, key, signature) values ('${ANNA}', 'x', 's')`);

	// Invite links: what was connected before them stays, and a waiting request can still be taken.
	await as(BO);
	await db.query(`insert into athletes (profile) values ('{"name": "Bo"}')`);
	await db.query(`select invite_coach('coach@x.test')`);
	await db.exec(`reset role; set test.uid = ''`);
	const links = () => rows('select * from coach_athletes order by athlete_id');
	const beforeInvites = await links();
	await db.exec(read('0006_coach_invite_links.sql'));
	assert.deepEqual(await links(), beforeInvites);
	await as(COACH);
	assert.equal((await rows('select * from sessions')).length, 1);
	await assert.rejects(db.query(`select invite_coach('coach@x.test')`), /does not exist/);

	const own = async () => (await rows('select coach_invite() as token'))[0].token;
	const token = await own();
	assert.equal(await own(), token);
	// Only through the functions, and only the coach's own.
	await refused('select * from coach_invites');
	const join = async (invite: string) =>
		(await rows(`select join_coach('${invite}') as name`))[0].name;
	assert.equal(await join(token), null);
	const check = async (invite: string) =>
		(await rows(`select check_invite('${invite}') as found`))[0].found;
	// Your own link is not one to connect through.
	assert.equal(await check(token), null);
	await as(ANNA);
	await refused('select coach_invite()');
	await refused('select * from coach_invites');

	// Bo's waiting request is accepted through the link, and Anna's link is left as it was. An
	// account created from the link has then used it.
	await db.exec(`reset role; set test.uid = ''`);
	const metadata = `update auth.users set raw_user_meta_data = raw_user_meta_data || '{"invite": "${token}"}' where id = '${BO}'`;
	await db.exec(metadata);
	await as(BO);
	assert.deepEqual(await check(token), { coach: 'N', connected: false });
	assert.equal(await join(token), 'N');
	assert.deepEqual(await check(token), { coach: 'N', connected: true });
	await db.exec(`reset role`);
	const [bo] = await rows(`select raw_user_meta_data as data from auth.users where id = '${BO}'`);
	assert.deepEqual(bo.data, { name: 'N' });
	await as(COACH);
	assert.equal((await rows('select * from athletes')).length, 2);
	await db.exec(`reset role`);
	const accepted = await links();
	assert.equal(accepted.length, 2);
	assert.ok(accepted.every((l) => l.accepted_at));
	await as(BO);
	await join(token);
	await db.exec(`reset role`);
	assert.deepEqual(await links(), accepted);

	// An athlete can disconnect, and only from their own coach.
	await as(BO);
	assert.equal(await changed('delete from coach_athletes'), 1);
	assert.equal(await join(token), 'N');

	// After removing an athlete, a new link keeps the old one from connecting them again.
	await as(COACH);
	assert.equal(await changed(`delete from coach_athletes where athlete_id <> '${anna.id}'`), 1);
	const renewed = (await rows('select reset_coach_invite() as token'))[0].token;
	assert.notEqual(renewed, token);
	await as(BO);
	assert.equal(await join(token), null);
	assert.equal((await rows('select * from coach_athletes')).length, 0);
	assert.equal(await join(renewed), 'N');
	await db.exec(`reset role; set test.uid = ''; set role anon`);
	await assert.rejects(db.query(`select join_coach('${renewed}')`), /permission/);
	await assert.rejects(db.query(`select check_invite('${renewed}')`), /permission/);

	// The function that removes a deleted athlete's videos first checks that the athlete is gone.
	await db.exec(`reset role; set role service_role`);
	await db.query('select id from athletes');

	await db.exec(`reset role; set test.uid = ''; set role anon`);
	await assert.rejects(db.query('select * from seen'), /permission/);
	await assert.rejects(db.query('select * from comments'), /permission/);
	await assert.rejects(db.query('select * from sessions'), /permission/);
	await assert.rejects(db.query('select coach_invite()'), /permission/);

	// Versions: what a refresh asks about instead of listing every row.
	await db.exec(`reset role; set test.uid = ''`);
	await db.exec(read('0008_log_versions.sql'));
	const version = async (table: string) =>
		(
			await rows(
				`select revision, removal from log_versions where athlete_id = '${anna.id}' and table_name = '${table}'`
			)
		)[0];
	const newest = async (table: string) =>
		(await rows(`select max(revision) as n from ${table} where athlete_id = '${anna.id}'`))[0].n;
	// What was there before has one too.
	assert.equal((await version('sessions')).revision, await newest('sessions'));

	await as(ANNA);
	const write = async (sql: string) => {
		const before = Number((await version('sessions')).revision);
		await db.query(sql);
		const { revision } = await version('sessions');
		assert.ok(Number(revision) > before);
		assert.equal(revision, await newest('sessions'));
	};
	await write(item('sessions', 's4'));
	await write(`update sessions set data = data || '{"notes": "v"}' where id = 's4'`);
	await write(
		item('sessions', 's4') + ` on conflict (athlete_id, id) do update set data = excluded.data`
	);
	// A row that goes is not among the newer ones, so it is counted apart.
	const counted = await version('sessions');
	await db.query(`delete from sessions where id = 's4'`);
	const after = await version('sessions');
	assert.ok(Number(after.removal) > Number(counted.removal));
	assert.equal(after.revision, counted.revision);

	// Read by whoever may read the athlete, and written by the database alone.
	await refused(`update log_versions set revision = 0`);
	await refused(`delete from log_versions`);
	await as(COACH);
	assert.ok((await version('sessions')).revision);
	await as(BO);
	assert.equal((await rows('select * from log_versions')).length, 0);
	await db.exec(`reset role; set test.uid = ''; set role anon`);
	await assert.rejects(db.query('select * from log_versions'), /permission/);

	// Deleting an athlete takes their versions along.
	await db.exec(`reset role`);
	await db.query(`delete from athletes where id = '${anna.id}'`);
	assert.equal(
		(await rows(`select * from log_versions where athlete_id = '${anna.id}'`)).length,
		0
	);
});
