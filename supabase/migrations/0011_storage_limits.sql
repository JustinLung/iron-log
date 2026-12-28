-- Bounds what one account can store. Sign-up stays open, so video, which is what costs, is only for
-- athletes with a coach: coaches are made by hand (0001) and athletes join through their link.
--
-- A file or row over these limits that is already there is not removed. Adding a size check fails
-- while a row breaks it, so nothing is half applied to data that does.

-- Whether another file may go into an athlete's folder: at most 500 files and 500 MB. Storage does
-- not reliably tell the policy how large the new file is, so this asks whether the folder is already
-- full: the last file in can take it over by up to the bucket's 200 MB, and uploads started at the
-- same moment can each do so. It bounds what a coached athlete stores by accident or neglect, not
-- what one who sets out to get round it can.
create function can_add_video(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select public.can_access_athlete(target)
		and exists (
			select 1 from public.coach_athletes c
			join public.profiles p on p.id = c.coach_id and p.is_coach
			where c.athlete_id = target and c.accepted_at is not null
		)
		and (
			select count(*) < 500
				and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 500 * 1024 * 1024
			from storage.objects o
			where o.bucket_id = 'training-videos' and o.name like target::text || '/%'
		);
$$;
revoke execute on function can_add_video(uuid) from public, anon;
grant execute on function can_add_video(uuid) to authenticated;

-- As in 0001 and 0004, with the limits, and only <athlete id>/<file>: nothing that empties a folder
-- looks further down.
drop policy video_upload on storage.objects;
create policy video_upload on storage.objects for insert
	with check (bucket_id = 'training-videos'
		and name ~ '^[^/]+/[^/]+$'
		and public.owns_athlete(((storage.foldername(name))[1])::uuid)
		and public.can_add_video(((storage.foldername(name))[1])::uuid));
drop policy coach_exercise_video_upload on storage.objects;
create policy coach_exercise_video_upload on storage.objects for insert
	with check (bucket_id = 'training-videos'
		and name ~ '^[^/]+/exercise-[^/]*$'
		and public.coaches_athlete(((storage.foldername(name))[1])::uuid)
		and public.can_add_video(((storage.foldername(name))[1])::uuid));

-- Sizes, several times what the app writes.
alter table programs add constraint size check (pg_column_size(data) < 2 * 1024 * 1024);
alter table sessions add constraint size check (pg_column_size(data) < 64 * 1024);
alter table records add constraint size check (pg_column_size(data) < 8 * 1024);
alter table competitions add constraint size check (pg_column_size(data) < 16 * 1024);
alter table custom_exercises add constraint size check (pg_column_size(data) < 16 * 1024);
alter table comments add constraint size check (pg_column_size(data) < 16 * 1024);
alter table athletes add constraint size check (
	pg_column_size(profile) < 4 * 1024
	and pg_column_size(settings) < 4 * 1024
	and pg_column_size(training_max) < 1024
);

update profiles set display_name = left(display_name, 200) where length(display_name) > 200;
alter table profiles add constraint name_length check (length(display_name) <= 200);
-- As in 0001, cutting a long name short rather than refusing the sign-up.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	insert into public.profiles (id, display_name)
	values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 200));
	return new;
end $$;

-- A size per row means little without a number of rows. Checked after the statement, over the rows
-- it added, so that writing over a row at the limit still works.
create function limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare over boolean;
begin
	execute format(
		'select exists (
			select 1 from public.%1$I where %2$I in (select %2$I from added)
			group by %2$I having count(*) > $1)',
		tg_table_name, tg_argv[0])
	into over using tg_argv[1]::int;
	if over then
		raise exception 'too many rows in %', tg_table_name using errcode = 'check_violation';
	end if;
	return null;
end $$;

do $$
declare t record;
begin
	for t in select * from (values
		('programs', 'athlete_id', 100),
		('sessions', 'athlete_id', 3000),
		('records', 'athlete_id', 2000),
		('competitions', 'athlete_id', 200),
		('custom_exercises', 'athlete_id', 300),
		('comments', 'athlete_id', 2000),
		('seen', 'profile_id', 20000)
	) as limits (name, owner, most)
	loop
		execute format('create trigger row_limit after insert on %I referencing new table as added
			for each statement execute function limit_rows(%L, %L)', t.name, t.owner, t.most);
	end loop;
end $$;
