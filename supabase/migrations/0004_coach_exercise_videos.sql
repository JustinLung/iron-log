-- A coach may add and remove the video of a custom exercise in an accepted athlete's folder. Those
-- files are named exercise-<id>; set and record videos stay the athlete's alone.
create policy coach_exercise_video_upload on storage.objects for insert
	with check (bucket_id = 'training-videos'
		and split_part(name, '/', 2) like 'exercise-%'
		and public.coaches_athlete(((storage.foldername(name))[1])::uuid));
create policy coach_exercise_video_delete on storage.objects for delete
	using (bucket_id = 'training-videos'
		and split_part(name, '/', 2) like 'exercise-%'
		and public.coaches_athlete(((storage.foldername(name))[1])::uuid));
