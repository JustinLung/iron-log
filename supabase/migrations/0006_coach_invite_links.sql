-- Athletes connect by opening their coach's invite link, instead of typing the coach's email.
-- Links already in coach_athletes are not touched, and requests still waiting can still be accepted.

-- One secret per coach. Not a column of profiles, which a coach's athletes can read. No policy and
-- no grant: it is only reachable through the functions below.
create table coach_invites (
	coach_id uuid primary key references profiles on delete cascade,
	token uuid not null unique default gen_random_uuid()
);
alter table coach_invites enable row level security;
revoke all on coach_invites from anon, authenticated;

-- The token in your own link, made the first time it is asked for.
create function coach_invite() returns uuid
language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
	if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_coach) then
		raise exception 'only a coach has an invite link' using errcode = 'insufficient_privilege';
	end if;
	insert into public.coach_invites (coach_id) values (auth.uid()) on conflict do nothing;
	select i.token into result from public.coach_invites i where i.coach_id = auth.uid();
	return result;
end $$;

-- Makes a new link, so that the old one stops working. Athletes already connected stay connected.
create function reset_coach_invite() returns uuid
language plpgsql security definer set search_path = '' as $$
begin
	delete from public.coach_invites where coach_id = auth.uid();
	return public.coach_invite();
end $$;

-- Who a link is from and whether you are connected to them already, to ask before connecting.
-- Null for a link that does not work (any more).
create function check_invite(invite uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
	select jsonb_build_object(
		'coach', coalesce(nullif(p.display_name, ''), 'your coach'),
		'connected', exists (
			select 1 from public.coach_athletes c
			join public.athletes a on a.id = c.athlete_id
			where c.coach_id = p.id and a.profile_id = auth.uid() and c.accepted_at is not null
		)
	)
	from public.coach_invites i
	join public.profiles p on p.id = i.coach_id and p.is_coach
	where i.token = check_invite.invite and p.id <> auth.uid();
$$;

-- Connects you to the coach whose link this is, without the coach having to accept. Returns the
-- coach's name, or null for a link that does not work (any more).
create function join_coach(invite uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
	coach uuid;
	coach_name text;
	athlete uuid;
begin
	select p.id, p.display_name into coach, coach_name
	from public.coach_invites i
	join public.profiles p on p.id = i.coach_id and p.is_coach
	where i.token = join_coach.invite;
	if coach is null or coach = auth.uid() then
		return null;
	end if;
	select a.id into athlete from public.athletes a where a.profile_id = auth.uid();
	if athlete is null then
		raise exception 'set up your athlete profile first';
	end if;
	insert into public.coach_athletes (coach_id, athlete_id, accepted_at)
	values (coach, athlete, now())
	on conflict (coach_id, athlete_id)
	do update set accepted_at = coalesce(public.coach_athletes.accepted_at, excluded.accepted_at);
	-- An account created from this link has used it, so that no device offers it again.
	update auth.users set raw_user_meta_data = raw_user_meta_data - 'invite'
	where id = auth.uid() and raw_user_meta_data ->> 'invite' = join_coach.invite::text;
	return coalesce(nullif(coach_name, ''), 'your coach');
end $$;

revoke execute on function coach_invite(), reset_coach_invite(), check_invite(uuid), join_coach(uuid)
	from public, anon;
grant execute on function coach_invite(), reset_coach_invite(), check_invite(uuid), join_coach(uuid)
	to authenticated;

drop function invite_coach(text);
