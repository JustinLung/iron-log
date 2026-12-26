-- Revisions: every write gets a new number, so that the app can write only over the version it
-- read, and can read only the rows that changed. The numbers come from one sequence, so a row that
-- is deleted and made again never repeats one.
create sequence revisions;
grant usage on sequence revisions to authenticated;

create function bump_revision() returns trigger language plpgsql set search_path = '' as $$
begin
	new.revision := nextval('public.revisions');
	return new;
end $$;

-- Comments on a set's video, from either side. Each side writes under its own name.
create table comments (
	athlete_id uuid not null references athletes on delete cascade,
	id text not null,
	data jsonb not null check (data ->> 'id' = id and data ->> 'author' in ('coach', 'athlete')),
	created_at timestamptz not null default now(),
	primary key (athlete_id, id)
);
alter table comments enable row level security;
revoke all on comments from anon, authenticated;
grant select, insert, update, delete on comments to authenticated;
create policy read on comments for select using (can_access_athlete(athlete_id));
create policy coach_write on comments for all
	using (coaches_athlete(athlete_id) and data ->> 'author' = 'coach')
	with check (coaches_athlete(athlete_id) and data ->> 'author' = 'coach');
create policy athlete_write on comments for all
	using (owns_athlete(athlete_id) and data ->> 'author' = 'athlete')
	with check (owns_athlete(athlete_id) and data ->> 'author' = 'athlete');
-- The videos are the athlete's, so removing one takes the whole thread with it.
create policy athlete_remove on comments for delete using (owns_athlete(athlete_id));

do $$
declare t text;
begin
	foreach t in array array['athletes', 'programs', 'sessions', 'records', 'competitions',
		'custom_exercises', 'comments']
	loop
		execute format('alter table %I add column revision bigint not null default nextval(''public.revisions'')', t);
		execute format('create trigger revision before insert or update on %I
			for each row execute function bump_revision()', t);
	end loop;
end $$;

-- What you have opened, so that a notification read on one device is read on the others.
create table seen (
	profile_id uuid not null default auth.uid() references profiles on delete cascade,
	key text not null check (length(key) <= 200),
	signature text not null check (length(signature) <= 200),
	primary key (profile_id, key)
);
alter table seen enable row level security;
revoke all on seen from anon, authenticated;
grant select, insert, update on seen to authenticated;
create policy own on seen for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());
