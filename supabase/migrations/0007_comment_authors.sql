-- A comment records who wrote it, so that one coach cannot change or delete another's.

-- An athlete's comments are certainly theirs. A coach's from before this could be any coach's, so
-- they stay without an author: only the athlete can remove them.
update comments c set data = c.data || jsonb_build_object('authorId', a.profile_id)
	from athletes a where a.id = c.athlete_id and c.data ->> 'author' = 'athlete';

-- Set here, whatever the app sends, and kept through every later write.
create function set_comment_author() returns trigger language plpgsql set search_path = '' as $$
begin
	if tg_op = 'INSERT' then
		new.data := new.data - 'authorId';
		if auth.uid() is not null then
			new.data := new.data || jsonb_build_object('authorId', auth.uid());
		end if;
	else
		new.data := new.data - 'authorId';
		if old.data ? 'authorId' then
			new.data := new.data || jsonb_build_object('authorId', old.data -> 'authorId');
		end if;
	end if;
	return new;
end $$;
create trigger author before insert or update on comments
	for each row execute function set_comment_author();

drop policy coach_write on comments;
create policy coach_write on comments for all
	using (coaches_athlete(athlete_id) and data ->> 'author' = 'coach'
		and data ->> 'authorId' = auth.uid()::text)
	with check (coaches_athlete(athlete_id) and data ->> 'author' = 'coach'
		and data ->> 'authorId' = auth.uid()::text);
