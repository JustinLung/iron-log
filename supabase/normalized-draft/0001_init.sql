-- IRONLOG schema. Every athlete-owned row carries athlete_id, and children reference
-- their parent by (id, athlete_id), so a row cannot be attached to someone else's parent.

create type lift_category as enum ('squat', 'bench', 'deadlift', 'accessory');
create type set_type as enum ('warmup', 'top', 'backoff', 'amrap', 'technique', 'working');
create type block_status as enum ('planned', 'active', 'completed');
create type session_status as enum ('in_progress', 'completed', 'skipped');
create type set_status as enum ('pending', 'done', 'skipped');
create type record_kind as enum ('competition', 'gym', 'rep', 'volume');
create type meet_status as enum ('upcoming', 'completed', 'withdrawn');
create type attempt_result as enum ('pending', 'good', 'missed');

create table profiles (
	id uuid primary key references auth.users on delete cascade,
	display_name text not null default '',
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table athletes (
	id uuid primary key default gen_random_uuid(),
	profile_id uuid not null unique references profiles on delete cascade,
	sex text not null check (sex in ('male', 'female')),
	weight_class text not null,
	bodyweight numeric(5, 2) not null check (bodyweight between 30 and 250),
	squat_training_max numeric(6, 2) not null default 0,
	bench_training_max numeric(6, 2) not null default 0,
	deadlift_training_max numeric(6, 2) not null default 0,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- The athlete invites and the coach accepts. The link grants nothing until accepted_at is set,
-- and either side can delete it.
create table coach_athletes (
	coach_id uuid not null references profiles on delete cascade,
	athlete_id uuid not null references athletes on delete cascade,
	accepted_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	primary key (coach_id, athlete_id)
);

create table exercise_library (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid references athletes on delete cascade, -- null means built in
	name text not null,
	category lift_category not null,
	movement_pattern text not null,
	equipment text not null,
	muscles text not null,
	description text not null default '',
	video_url text check (video_url = '' or video_url ~* '^https?://'),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table training_programs (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null references athletes on delete cascade,
	name text not null,
	description text not null default '',
	start_date date not null,
	archived boolean not null default false,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id)
);

create table training_blocks (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	program_id uuid not null,
	name text not null,
	start_date date not null,
	objective text not null default '',
	status block_status not null default 'planned',
	position int not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (program_id, athlete_id) references training_programs (id, athlete_id) on delete cascade
);

create table training_weeks (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	block_id uuid not null,
	position int not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (block_id, athlete_id) references training_blocks (id, athlete_id) on delete cascade
);

create table training_days (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	week_id uuid not null,
	name text not null,
	weekday smallint not null check (weekday between 0 and 6),
	duration_min int not null,
	position int not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (week_id, athlete_id) references training_weeks (id, athlete_id) on delete cascade
);

-- References to exercise_library are deferred: deleting an account removes the athlete's custom
-- exercises and the rows using them together, and the check must run after both are gone.
create table exercises (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	day_id uuid not null,
	library_id uuid not null references exercise_library deferrable initially deferred,
	tempo text not null default '',
	rest_sec int not null default 150,
	notes text not null default '',
	position int not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (day_id, athlete_id) references training_days (id, athlete_id) on delete cascade
);

create table prescribed_sets (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	exercise_id uuid not null,
	type set_type not null,
	sets int not null check (sets between 1 and 20),
	reps int not null check (reps between 1 and 100),
	weight numeric(6, 2),
	percent numeric(5, 2),
	rpe numeric(3, 1) check (rpe between 5 and 10),
	position int not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	foreign key (exercise_id, athlete_id) references exercises (id, athlete_id) on delete cascade
);

create table workout_sessions (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null references athletes on delete cascade,
	day_id uuid,
	name text not null,
	week_label text not null default '',
	session_date date not null,
	status session_status not null,
	started_at timestamptz,
	duration_min int not null default 0,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	-- Deleting a planned day keeps the logged workout.
	foreign key (day_id, athlete_id) references training_days (id, athlete_id) on delete set null (day_id)
);

create table completed_sets (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	session_id uuid not null,
	library_id uuid not null references exercise_library deferrable initially deferred,
	exercise_position int not null,
	position int not null,
	type set_type not null,
	target_reps int not null,
	target_weight numeric(6, 2),
	target_rpe numeric(3, 1),
	weight numeric(6, 2),
	reps int,
	rpe numeric(3, 1) check (rpe between 5 and 10),
	status set_status not null default 'pending',
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (session_id, athlete_id) references workout_sessions (id, athlete_id) on delete cascade
);

create table session_notes (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	session_id uuid not null,
	library_id uuid references exercise_library deferrable initially deferred, -- null is a note on the whole session
	body text not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	foreign key (session_id, athlete_id) references workout_sessions (id, athlete_id) on delete cascade
);

create table personal_records (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null references athletes on delete cascade,
	library_id uuid not null references exercise_library deferrable initially deferred,
	kind record_kind not null,
	weight numeric(6, 2) not null check (weight > 0),
	reps int not null check (reps > 0),
	achieved_on date not null,
	video_url text check (video_url = '' or video_url ~* '^https?://'),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table competitions (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null references athletes on delete cascade,
	name text not null,
	held_on date not null,
	federation text not null,
	weight_class text not null,
	bodyweight numeric(5, 2) not null,
	location text not null,
	status meet_status not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id)
);

create table competition_attempts (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	competition_id uuid not null,
	lift lift_category not null check (lift <> 'accessory'),
	attempt smallint not null check (attempt between 1 and 3),
	weight numeric(6, 2),
	result attempt_result not null default 'pending',
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (competition_id, lift, attempt),
	foreign key (competition_id, athlete_id) references competitions (id, athlete_id) on delete cascade
);

create table training_videos (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	session_id uuid not null,
	set_id uuid not null,
	library_id uuid not null references exercise_library deferrable initially deferred,
	storage_path text not null unique,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (id, athlete_id),
	foreign key (session_id, athlete_id) references workout_sessions (id, athlete_id) on delete cascade,
	foreign key (set_id, athlete_id) references completed_sets (id, athlete_id) on delete cascade,
	check (storage_path like athlete_id::text || '/%')
);

create table video_comments (
	id uuid primary key default gen_random_uuid(),
	athlete_id uuid not null,
	video_id uuid not null,
	-- Null once the author deletes their account; the comment stays on the athlete's video.
	author_id uuid default auth.uid() references profiles on delete set null,
	parent_id uuid,
	at_seconds numeric(8, 2) not null default 0,
	body text not null,
	resolved boolean not null default false,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	foreign key (video_id, athlete_id) references training_videos (id, athlete_id) on delete cascade,
	unique (id, video_id),
	-- A reply stays on the same video as its parent.
	foreign key (parent_id, video_id) references video_comments (id, video_id) on delete cascade
);

-- Indexes on the columns queries and policies filter by.
create index on coach_athletes (athlete_id);
create index on exercise_library (athlete_id);
create index on training_programs (athlete_id);
create index on training_blocks (program_id);
create index on training_weeks (block_id);
create index on training_days (week_id);
create index on exercises (day_id);
create index on prescribed_sets (exercise_id);
create index on workout_sessions (athlete_id, session_date desc);
create index on completed_sets (session_id);
create index on completed_sets (athlete_id, library_id);
create index on session_notes (session_id);
create index on personal_records (athlete_id, library_id, achieved_on desc);
create index on competitions (athlete_id, held_on desc);
create index on training_videos (session_id);
create index on video_comments (video_id, at_seconds);

create function owns_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (select 1 from public.athletes a where a.id = target and a.profile_id = auth.uid());
$$;

create function can_access_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select public.owns_athlete(target) or exists (
		select 1 from public.coach_athletes c
		where c.athlete_id = target and c.coach_id = auth.uid() and c.accepted_at is not null
	);
$$;

-- Lets a coach see who invited them before accepting.
create function invited_by(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.athletes a
		join public.coach_athletes c on c.athlete_id = a.id
		where a.profile_id = target and c.coach_id = auth.uid()
	);
$$;

create function touch_updated_at() returns trigger language plpgsql as $$
begin
	new.updated_at = now();
	return new;
end $$;

-- A foreign key ignores row level security, so without this a row could point at another
-- athlete's custom exercise and stop its owner from ever deleting it.
create function check_library_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	if exists (
		select 1 from public.exercise_library l
		where l.id = new.library_id and l.athlete_id <> new.athlete_id
	) then
		raise exception 'exercise belongs to another athlete' using errcode = 'check_violation';
	end if;
	return new;
end $$;

-- Moving an exercise would break the rule above after the fact.
create function keep_library_owner() returns trigger language plpgsql as $$
begin
	if new.athlete_id is distinct from old.athlete_id then
		raise exception 'an exercise cannot change owner' using errcode = 'check_violation';
	end if;
	return new;
end $$;
create trigger keep_owner before update on exercise_library
	for each row execute function keep_library_owner();

do $$
declare t text;
begin
	foreach t in array array['profiles', 'athletes', 'coach_athletes', 'exercise_library',
		'training_programs', 'training_blocks', 'training_weeks', 'training_days', 'exercises',
		'prescribed_sets', 'workout_sessions', 'completed_sets', 'session_notes',
		'personal_records', 'competitions', 'competition_attempts', 'training_videos',
		'video_comments']
	loop
		execute format('alter table %I enable row level security', t);
		execute format('create trigger touch before update on %I for each row execute function touch_updated_at()', t);
	end loop;

	foreach t in array array['exercises', 'completed_sets', 'session_notes', 'personal_records',
		'training_videos']
	loop
		execute format('create trigger library_owner before insert or update of library_id, athlete_id on %I for each row execute function check_library_owner()', t);
	end loop;

	-- Programming: athlete and coach may both write.
	foreach t in array array['training_programs', 'training_blocks', 'training_weeks',
		'training_days', 'exercises', 'prescribed_sets']
	loop
		execute format('create policy access on %I for all using (can_access_athlete(athlete_id)) with check (can_access_athlete(athlete_id))', t);
	end loop;

	-- Performance data: athlete writes, coach reads.
	foreach t in array array['workout_sessions', 'completed_sets', 'session_notes',
		'personal_records', 'competitions', 'competition_attempts', 'training_videos']
	loop
		execute format('create policy read on %I for select using (can_access_athlete(athlete_id))', t);
		execute format('create policy write on %I for all using (owns_athlete(athlete_id)) with check (owns_athlete(athlete_id))', t);
	end loop;
end $$;

create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy linked_profiles on profiles for select using (
	exists (select 1 from athletes a where a.profile_id = profiles.id and can_access_athlete(a.id))
	or exists (
		select 1 from coach_athletes c
		where c.coach_id = profiles.id and c.accepted_at is not null and owns_athlete(c.athlete_id)
	)
	or invited_by(profiles.id)
);

create policy read on athletes for select using (profile_id = auth.uid() or can_access_athlete(id));
create policy write on athletes for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy read on coach_athletes for select using (coach_id = auth.uid() or owns_athlete(athlete_id));
create policy invite on coach_athletes for insert with check (owns_athlete(athlete_id));
create policy accept on coach_athletes for update using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy remove on coach_athletes for delete using (coach_id = auth.uid() or owns_athlete(athlete_id));
revoke insert, update on coach_athletes from anon, authenticated;
grant insert (coach_id, athlete_id) on coach_athletes to authenticated;
grant update (accepted_at) on coach_athletes to authenticated;

create policy read on exercise_library for select using (athlete_id is null or can_access_athlete(athlete_id));
create policy write on exercise_library for all using (can_access_athlete(athlete_id)) with check (can_access_athlete(athlete_id));

create policy read on video_comments for select using (can_access_athlete(athlete_id));
create policy write on video_comments for insert with check (can_access_athlete(athlete_id) and author_id = auth.uid());
create policy resolve on video_comments for update using (can_access_athlete(athlete_id)) with check (can_access_athlete(athlete_id));
create policy remove on video_comments for delete using (author_id = auth.uid());
revoke update on video_comments from authenticated;
grant update (resolved) on video_comments to authenticated;

create function handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	insert into public.profiles (id) values (new.id);
	return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Private bucket; object paths start with the athlete id.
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
