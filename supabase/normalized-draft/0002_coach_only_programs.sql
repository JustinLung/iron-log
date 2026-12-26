-- Coaches write programs. Athletes read their program and write their own training log.
--
-- Make someone a coach from the SQL editor or with the service role. Users cannot do it:
--   update profiles set is_coach = true where id = '<auth user id>';
--
-- The link works as in 0001: the athlete inserts (coach_id, athlete_id) and the coach sets
-- accepted_at. It gives nothing unless that profile is a coach.

alter table profiles add column is_coach boolean not null default false;

-- Profiles are created by handle_new_user(). Without this, anyone could make themselves a coach.
revoke insert, update, delete on profiles from anon, authenticated;
grant update (display_name) on profiles to authenticated;

create function coaches_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.coach_athletes c
		join public.profiles p on p.id = c.coach_id
		where c.athlete_id = target and c.coach_id = auth.uid()
			and c.accepted_at is not null and p.is_coach
	);
$$;

-- An athlete sees their own data, a coach sees their athletes. Every read policy uses this.
create or replace function can_access_athlete(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select public.owns_athlete(target) or public.coaches_athlete(target);
$$;

do $$
declare t text;
begin
	foreach t in array array['training_programs', 'training_blocks', 'training_weeks',
		'training_days', 'exercises', 'prescribed_sets']
	loop
		execute format('drop policy access on %I', t);
		execute format('create policy read on %I for select using (can_access_athlete(athlete_id))', t);
		execute format('create policy write on %I for all using (coaches_athlete(athlete_id)) with check (coaches_athlete(athlete_id))', t);
	end loop;
end $$;

-- Athletes: no delete from the client, because it would cascade to the coach's programs.
drop policy write on athletes;
create policy create_own on athletes for insert with check (profile_id = auth.uid());
create policy edit on athletes for update
	using (profile_id = auth.uid() or coaches_athlete(id))
	with check (profile_id = auth.uid() or coaches_athlete(id));

-- Training maxes set the weight of every percentage prescription, so they belong to the coach.
-- Everything else about an athlete belongs to the athlete.
-- Change an athlete with update, not upsert: the insert branch below zeroes the proposed maxes.
create function guard_athlete() returns trigger language plpgsql set search_path = '' as $$
begin
	-- The SQL editor and the service role have no user.
	if auth.uid() is null then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.squat_training_max := 0;
		new.bench_training_max := 0;
		new.deadlift_training_max := 0;
		return new;
	end if;
	if new.id is distinct from old.id or new.profile_id is distinct from old.profile_id then
		raise exception 'an athlete cannot be reassigned' using errcode = 'insufficient_privilege';
	end if;
	if (new.squat_training_max, new.bench_training_max, new.deadlift_training_max)
		is distinct from (old.squat_training_max, old.bench_training_max, old.deadlift_training_max)
		and not public.coaches_athlete(old.id)
	then
		raise exception 'only a coach can change training maxes' using errcode = 'insufficient_privilege';
	end if;
	if old.profile_id <> auth.uid()
		and (new.sex, new.weight_class, new.bodyweight)
			is distinct from (old.sex, old.weight_class, old.bodyweight)
	then
		raise exception 'a coach can only change training maxes' using errcode = 'insufficient_privilege';
	end if;
	return new;
end $$;
create trigger guard before insert or update on athletes
	for each row execute function guard_athlete();

-- Custom exercises: once one is in a program, renaming or recategorising it changes the
-- program, so from then on only the coach may edit it.
create function in_program(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (select 1 from public.exercises e where e.library_id = target);
$$;

drop policy write on exercise_library;
create policy create_row on exercise_library for insert
	with check (owns_athlete(athlete_id) or coaches_athlete(athlete_id));
create policy edit_row on exercise_library for update
	using (coaches_athlete(athlete_id) or (owns_athlete(athlete_id) and not in_program(id)))
	with check (coaches_athlete(athlete_id) or owns_athlete(athlete_id));
create policy remove_row on exercise_library for delete
	using (coaches_athlete(athlete_id) or (owns_athlete(athlete_id) and not in_program(id)));
