-- Velocity tracking: the coach decides per athlete whether they log bar velocity.
alter table athletes add column velocity_tracking boolean not null default false;

-- As in 0001, with velocity_tracking belonging to the coach like the training maxes.
create or replace function guard_athlete() returns trigger language plpgsql set search_path = '' as $$
begin
	-- The SQL editor and the service role have no user.
	if auth.uid() is null then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.training_max := '{"squat": 0, "bench": 0, "deadlift": 0}';
		new.velocity_tracking := false;
		return new;
	end if;
	if new.id <> old.id or new.profile_id <> old.profile_id then
		raise exception 'an athlete cannot be reassigned' using errcode = 'insufficient_privilege';
	end if;
	if (new.training_max, new.velocity_tracking) is distinct from (old.training_max, old.velocity_tracking)
		and not public.coaches_athlete(old.id)
	then
		raise exception 'only a coach can change training maxes and velocity tracking'
			using errcode = 'insufficient_privilege';
	end if;
	if old.profile_id <> auth.uid()
		and (new.profile, new.settings) is distinct from (old.profile, old.settings)
	then
		raise exception 'a coach can only change training maxes and velocity tracking'
			using errcode = 'insufficient_privilege';
	end if;
	return new;
end $$;
