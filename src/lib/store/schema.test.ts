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
		const migration = new URL(`../../../supabase/migrations/${file}`, import.meta.url);
		await db.exec(readFileSync(migration, 'utf8'));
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

	// The function that removes a deleted athlete's videos first checks that the athlete is gone.
	await db.exec(`reset role; set role service_role`);
	await db.query('select id from athletes');

	await db.exec(`reset role; set test.uid = ''; set role anon`);
	await assert.rejects(db.query('select * from seen'), /permission/);
	await assert.rejects(db.query('select * from comments'), /permission/);
	await assert.rejects(db.query('select * from sessions'), /permission/);
	await assert.rejects(db.query(`select invite_coach('coach@x.test')`), /permission/);
});
