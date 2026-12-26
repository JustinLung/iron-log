-- The remove-videos function runs as service_role and checks that an athlete is gone before it
-- deletes their files. Without this it is refused and the files stay.
grant select on athletes to service_role;
