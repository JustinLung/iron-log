-- Lets someone delete their own account. Their rows go with the user through the foreign keys:
-- profile, athlete, log, coach links, invite link and what they had opened.
--
-- Video files cannot be removed from SQL, so the app removes them through the storage API. This
-- refuses while any are left, so that no account is deleted with its videos still stored.
create function delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
	if auth.uid() is null then
		raise exception 'not signed in' using errcode = 'insufficient_privilege';
	end if;
	if exists (
		select 1 from storage.objects o
		join public.athletes a on a.id::text = split_part(o.name, '/', 1)
		where o.bucket_id = 'training-videos' and a.profile_id = auth.uid()
	) then
		raise exception 'remove your videos first' using errcode = 'object_not_in_prerequisite_state';
	end if;
	delete from auth.users where id = auth.uid();
end $$;

revoke execute on function delete_account() from public, anon;
grant execute on function delete_account() to authenticated;
