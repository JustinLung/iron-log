-- IRONLOG. One row per program, session, record, meet and custom exercise, holding the object the
-- app validates with Zod. Permissions are the table in spec/rules.md.
--
-- Make someone a coach from the SQL editor. Users cannot do it themselves:
--   update profiles set is_coach = true
--   where id = (select id from auth.users where email = 'coach@example.com');

create table profiles (
	id uuid primary key references auth.users on delete cascade,
	display_name text not null default '',
	is_coach boolean not null default false
);

create table athletes (
	id uuid primary key default gen_random_uuid(),
	profile_id uuid not null unique default auth.uid() references profiles on delete cascade,
	profile jsonb not null,
	settings jsonb not null default '{"roundTo": 2.5, "restTimerSound": true}',
	training_max jsonb not null default '{"squat": 0, "bench": 0, "deadlift": 0}'
);

-- The athlete invites (invite_coach) and the coach accepts. Either side can remove the link.
create table coach_athletes (
	coach_id uuid not null references profiles on delete cascade,
	athlete_id uuid not null references athletes on delete cascade,
	accepted_at timestamptz,
	primary key (coach_id, athlete_id)
);
create index on coach_athletes (athlete_id);

create function handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	insert into public.profiles (id, display_name)
	values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));
	return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
	for each row execute function handle_new_user();

create function owns_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (select 1 from public.athletes a where a.id = target and a.profile_id = auth.uid());
$$;

create function coaches_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.coach_athletes c
		join public.profiles p on p.id = c.coach_id
		where c.athlete_id = target and c.coach_id = auth.uid()
			and c.accepted_at is not null and p.is_coach
	);
$$;

create function can_access_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select public.owns_athlete(target) or public.coaches_athlete(target);
$$;

-- Whether a profile is on the other end of one of your links, so you can see its name.
create function linked_to(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.coach_athletes c
		join public.athletes a on a.id = c.athlete_id
		where (c.coach_id = auth.uid() and a.profile_id = target)
			or (c.coach_id = target and a.profile_id = auth.uid())
	);
$$;

-- Says nothing about whether the address exists or belongs to a coach.
create function invite_coach(email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
	insert into public.coach_athletes (coach_id, athlete_id)
	select p.id, a.id
	from auth.users u
	join public.profiles p on p.id = u.id and p.is_coach
	join public.athletes a on a.profile_id = auth.uid()
	where lower(u.email) = lower(trim(invite_coach.email)) and p.id <> auth.uid()
	on conflict do nothing;
end $$;

-- The name behind each invitation or link a coach has. The athlete's row stays closed until
-- accepted.
create function pending_invites() returns table (athlete_id uuid, name text)
language sql stable security definer set search_path = '' as $$
	select a.id, a.profile ->> 'name'
	from public.coach_athletes c
	join public.athletes a on a.id = c.athlete_id
	where c.coach_id = auth.uid();
$$;

-- Training maxes set the weight of every percentage prescription, so they belong to the coach.
-- Everything else about an athlete belongs to the athlete.
create function guard_athlete() returns trigger language plpgsql set search_path = '' as $$
begin
	-- The SQL editor and the service role have no user.
	if auth.uid() is null then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.training_max := '{"squat": 0, "bench": 0, "deadlift": 0}';
		return new;
	end if;
	if new.id <> old.id or new.profile_id <> old.profile_id then
		raise exception 'an athlete cannot be reassigned' using errcode = 'insufficient_privilege';
	end if;
	if new.training_max is distinct from old.training_max and not public.coaches_athlete(old.id) then
		raise exception 'only a coach can change training maxes' using errcode = 'insufficient_privilege';
	end if;
	if old.profile_id <> auth.uid()
		and (new.profile, new.settings) is distinct from (old.profile, old.settings)
	then
		raise exception 'a coach can only change training maxes' using errcode = 'insufficient_privilege';
	end if;
	return new;
end $$;
create trigger guard before insert or update on athletes
	for each row execute function guard_athlete();

alter table profiles enable row level security;
alter table athletes enable row level security;
alter table coach_athletes enable row level security;

create policy read on profiles for select using (id = auth.uid() or linked_to(id));

create policy read on athletes for select using (profile_id = auth.uid() or coaches_athlete(id));
create policy create_own on athletes for insert with check (profile_id = auth.uid());
-- No delete: it would take the coach's programs with it.
create policy edit on athletes for update
	using (profile_id = auth.uid() or coaches_athlete(id))
	with check (profile_id = auth.uid() or coaches_athlete(id));

create policy read on coach_athletes for select using (coach_id = auth.uid() or owns_athlete(athlete_id));
create policy accept on coach_athletes for update using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy remove on coach_athletes for delete using (coach_id = auth.uid() or owns_athlete(athlete_id));

-- Supabase does not expose new tables by default on every project, so grant what is used.
revoke all on profiles, athletes, coach_athletes from anon, authenticated;
grant select on profiles to authenticated;
grant select, insert, update on athletes to authenticated;
grant select, delete on coach_athletes to authenticated;
grant update (accepted_at) on coach_athletes to authenticated;
revoke execute on function invite_coach(text) from public, anon;
grant execute on function invite_coach(text) to authenticated;
revoke execute on function pending_invites() from public, anon;
grant execute on function pending_invites() to authenticated;

do $$
declare t text;
begin
	foreach t in array array['programs', 'sessions', 'records', 'competitions', 'custom_exercises']
	loop
		execute format('create table %I (
			athlete_id uuid not null references athletes on delete cascade,
			id text not null,
			data jsonb not null check (data ->> ''id'' = id),
			created_at timestamptz not null default now(),
			primary key (athlete_id, id))', t);
		execute format('alter table %I enable row level security', t);
		execute format('revoke all on %I from anon, authenticated', t);
		execute format('grant select, insert, update, delete on %I to authenticated', t);
		execute format('create policy read on %I for select using (can_access_athlete(athlete_id))', t);
	end loop;

	-- The coach writes programs. The athlete writes what they did.
	execute 'create policy write on programs for all
		using (coaches_athlete(athlete_id)) with check (coaches_athlete(athlete_id))';
	foreach t in array array['sessions', 'records', 'competitions']
	loop
		execute format('create policy write on %I for all using (owns_athlete(athlete_id)) with check (owns_athlete(athlete_id))', t);
	end loop;
end $$;

-- Once a custom exercise is in a program, renaming it changes the program, so from then on only
-- the coach may edit or delete it.
create function in_program(athlete uuid, exercise text) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.programs p
		where p.athlete_id = athlete
			and jsonb_path_exists(p.data, '$.**.exerciseId ? (@ == $id)', jsonb_build_object('id', exercise))
	);
$$;

create policy create_row on custom_exercises for insert with check (can_access_athlete(athlete_id));
create policy edit_row on custom_exercises for update
	using (coaches_athlete(athlete_id) or (owns_athlete(athlete_id) and not in_program(athlete_id, id)))
	with check (can_access_athlete(athlete_id));
create policy remove_row on custom_exercises for delete
	using (coaches_athlete(athlete_id) or (owns_athlete(athlete_id) and not in_program(athlete_id, id)));

-- Private bucket; object paths are <athlete id>/<video id>.
-- The type is the one the client declares; the file contents are not inspected.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('training-videos', 'training-videos', false, 209715200, -- 200 MB
	array['video/mp4', 'video/quicktime', 'video/webm']);
create policy video_read on storage.objects for select
	using (bucket_id = 'training-videos' and public.can_access_athlete(((storage.foldername(name))[1])::uuid));
create policy video_upload on storage.objects for insert
	with check (bucket_id = 'training-videos' and public.owns_athlete(((storage.foldername(name))[1])::uuid));
create policy video_delete on storage.objects for delete
	using (bucket_id = 'training-videos' and public.owns_athlete(((storage.foldername(name))[1])::uuid));
