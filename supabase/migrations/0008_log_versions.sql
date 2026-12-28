-- How far each athlete's log has moved, table by table, so that a refresh asks for one row per
-- athlete and table instead of listing every row of every log.
create table log_versions (
	athlete_id uuid not null references athletes on delete cascade,
	table_name text not null,
	-- The number of the newest write.
	revision bigint not null default 0,
	-- Moves when a row goes, which no newer row would show.
	removal bigint not null default 0,
	primary key (athlete_id, table_name)
);
alter table log_versions enable row level security;
revoke all on log_versions from anon, authenticated;
grant select on log_versions to authenticated;
create policy read on log_versions for select using (can_access_athlete(athlete_id));

-- In place of bump_revision on the log tables. The number is taken while holding the athlete's
-- version of that table, so that writes are committed in the order of their numbers: a read can
-- never see a version and still miss an older row on its way.
create function bump_log_revision() returns trigger language plpgsql security definer set search_path = '' as $$
begin
	insert into public.log_versions as v (athlete_id, table_name, revision)
		values (new.athlete_id, tg_table_name, nextval('public.revisions'))
		on conflict (athlete_id, table_name) do update set revision = nextval('public.revisions')
		returning v.revision into new.revision;
	return new;
end $$;

create function note_removal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
	-- Nothing to note when the athlete is going too.
	insert into public.log_versions (athlete_id, table_name, removal)
		select old.athlete_id, tg_table_name, nextval('public.revisions')
		where exists (select 1 from public.athletes where id = old.athlete_id)
		on conflict (athlete_id, table_name) do update set removal = nextval('public.revisions');
	return null;
end $$;

do $$
declare t text;
begin
	foreach t in array array['programs', 'sessions', 'records', 'competitions', 'custom_exercises',
		'comments']
	loop
		execute format('drop trigger revision on %I', t);
		execute format('create trigger revision before insert or update on %I
			for each row execute function bump_log_revision()', t);
		execute format('create trigger removal after delete on %I
			for each row execute function note_removal()', t);
		-- A row moved to another athlete or id has gone from where it was.
		execute format('create trigger moved after update on %I for each row
			when (old.athlete_id <> new.athlete_id or old.id <> new.id)
			execute function note_removal()', t);
		execute format('create index on %I (athlete_id, revision)', t);
		execute format('insert into log_versions (athlete_id, table_name, revision)
			select athlete_id, %L, max(revision) from %I group by athlete_id', t, t);
	end loop;
end $$;
