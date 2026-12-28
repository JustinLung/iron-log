-- Everyone may change their own name, which is what the other side of a coach link is shown. Only
-- that column is granted, so is_coach stays out of reach.
grant update (display_name) on profiles to authenticated;
create policy rename on profiles for update using (id = auth.uid()) with check (id = auth.uid());
