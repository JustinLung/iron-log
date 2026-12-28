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
	create table storage.objects (bucket_id text, name text, metadata jsonb);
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
});

test('everyone can change their own name and nothing else of a profile', async () => {
	const db = new PGlite();
	await db.exec(SUPABASE);
	await db.exec(read('0001_init.sql'));
	await db.exec(read('0009_own_display_name.sql'));
	for (const [id, email] of [
		[COACH, 'coach@x.test'],
		[ANNA, 'anna@x.test']
	]) {
		await db.query(`insert into auth.users values ($1, $2, '{}')`, [id, email]);
	}
	await db.query('update profiles set is_coach = true where id = $1', [COACH]);

	await db.exec(`set test.uid = '${COACH}'; set role authenticated`);
	const changed = async (sql: string) => (await db.query(sql)).affectedRows ?? 0;
	const rename = (id: string) =>
		changed(`update profiles set display_name = 'Kim' where id = '${id}'`);
	assert.equal(await rename(COACH), 1);
	assert.equal(await rename(ANNA), 0);
	await assert.rejects(db.query('update profiles set is_coach = false'), /permission/);
	await db.exec('reset role; set role anon');
	await assert.rejects(rename(COACH), /permission/);
});

test('deleting your account takes your rows, once your videos are gone', async () => {
	const db = new PGlite();
	await db.exec(SUPABASE);
	for (const file of [
		'0001_init.sql',
		'0002_velocity_tracking.sql',
		'0003_revisions_comments_seen.sql',
		'0006_coach_invite_links.sql',
		'0010_delete_account.sql'
	]) {
		await db.exec(read(file));
	}
	for (const [id, email] of [
		[COACH, 'coach@x.test'],
		[ANNA, 'anna@x.test']
	]) {
		await db.query(`insert into auth.users values ($1, $2, '{}')`, [id, email]);
	}
	await db.query('update profiles set is_coach = true where id = $1', [COACH]);
	const as = (id: string) => db.exec(`reset role; set test.uid = '${id}'; set role authenticated`);
	const count = async (table: string) => {
		await db.exec(`reset role; set test.uid = ''`);
		return (await db.query(`select * from ${table}`)).rows.length;
	};

	await as(ANNA);
	const athlete = (
		await db.query<{ id: string }>(`insert into athletes (profile) values ('{}') returning id`)
	).rows[0].id;
	await db.query(`insert into records (athlete_id, id, data) values ($1, 'r1', '{"id": "r1"}')`, [
		athlete
	]);
	await db.query(`insert into seen (key, signature) values ('k', 's')`);
	await db.exec('reset role');
	await db.query('insert into coach_athletes values ($1, $2, now())', [COACH, athlete]);
	await db.query(`insert into storage.objects values ('training-videos', $1)`, [`${athlete}/clip`]);

	// A coach can go while an athlete's videos are stored: the log is the athlete's.
	await as(COACH);
	await db.query('select delete_account()');
	assert.equal(await count('profiles'), 1);
	assert.equal(await count('coach_athletes'), 0);
	assert.equal(await count('records'), 1);

	await as(ANNA);
	await assert.rejects(db.query('select delete_account()'), /remove your videos first/);
	assert.equal(await count('athletes'), 1);
	await db.exec('delete from storage.objects');
	await as(ANNA);
	await db.query('select delete_account()');
	for (const table of ['auth.users', 'profiles', 'athletes', 'records', 'seen']) {
		assert.equal(await count(table), 0, table);
	}
	await db.exec('set role anon');
	await assert.rejects(db.query('select delete_account()'), /permission/);
});

test('what one account can store is bounded', async () => {
	const db = new PGlite();
	await db.exec(SUPABASE);
	for (const file of [
		'0001_init.sql',
		'0002_velocity_tracking.sql',
		'0003_revisions_comments_seen.sql',
		'0004_coach_exercise_videos.sql',
		'0006_coach_invite_links.sql',
		'0009_own_display_name.sql',
		'0011_storage_limits.sql'
	]) {
		await db.exec(read(file));
	}
	for (const [id, email, name] of [
		[COACH, 'coach@x.test', 'Kim'],
		[ANNA, 'anna@x.test', 'n'.repeat(500)]
	]) {
		await db.query('insert into auth.users values ($1, $2, $3)', [id, email, { name }]);
	}
	await db.query('update profiles set is_coach = true where id = $1', [COACH]);
	const as = (id: string) => db.exec(`reset role; set test.uid = '${id}'; set role authenticated`);
	const refused = (sql: string, params: unknown[] = []) =>
		assert.rejects(db.query(sql, params), /row-level|violates|too many/);

	// A long name is cut short at sign-up, and refused afterwards.
	await as(ANNA);
	const [profile] = (
		await db.query<{ length: number }>('select length(display_name) from profiles')
	).rows;
	assert.equal(profile.length, 200);
	await refused('update profiles set display_name = $1', ['n'.repeat(201)]);

	const athlete = (
		await db.query<{ id: string }>(`insert into athletes (profile) values ('{}') returning id`)
	).rows[0].id;
	const upload = (file: string, size = 1) =>
		`insert into storage.objects values ('training-videos', '${athlete}/${file}', '{"size": ${size}}')`;

	// Video needs a coach.
	await refused(upload('v1'));
	await db.exec('reset role');
	await db.query('insert into coach_athletes values ($1, $2, null)', [COACH, athlete]);
	await as(ANNA);
	await refused(upload('v1'));
	await db.exec('reset role; update coach_athletes set accepted_at = now()');
	await as(ANNA);
	await db.query(upload('v1'));
	await refused(upload('sub/v2'));
	await as(COACH);
	await refused(upload('exercise-1/nested'));
	await refused(upload('sub/exercise-1'));
	await db.query(upload('exercise-1'));

	// Once 500 MB is stored nothing more goes in, from either side.
	await as(ANNA);
	await db.query(upload('big', 500 * 1024 * 1024));
	await refused(upload('v3'));
	await as(COACH);
	await refused(upload('exercise-2'));
	await db.exec('reset role; delete from storage.objects');
	await db.exec(`insert into storage.objects
		select 'training-videos', '${athlete}/' || n, '{"size": 1}' from generate_series(1, 500) n`);
	await as(ANNA);
	await refused(upload('v4'));

	// Rows have a largest size.
	const big = 'x'.repeat(70_000);
	const session = 'insert into sessions (athlete_id, id, data) values ($1, $2, $3)';
	await refused(session, [athlete, 's', { id: 's', notes: big }]);
	await refused('update athletes set profile = $1', [{ name: big }]);
	await refused('update athletes set settings = $1', [{ note: big }]);

	// And there are only so many of them, though one at the limit can still be written over.
	const fill = (from: number, to: number) =>
		`insert into competitions (athlete_id, id, data)
		select '${athlete}', n::text, jsonb_build_object('id', n::text)
		from generate_series(${from}, ${to}) n`;
	await db.query(fill(1, 200));
	await refused(fill(201, 201));
	await db.query(
		`${fill(200, 200)} on conflict (athlete_id, id) do update set data = excluded.data`
	);
});
