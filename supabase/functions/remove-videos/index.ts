// Removes the video files of a deleted athlete. Called by a database webhook on deleting a row of
// `athletes` (see README). It only ever removes the files of an athlete who no longer exists, so a
// forged call cannot delete anyone's videos.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { removeOrphanedVideos } from './remove.ts';

Deno.serve(async (request) => {
	const payload = await request.json().catch(() => null);
	const id = payload?.type === 'DELETE' ? payload.old_record?.id : undefined;
	if (typeof id !== 'string') return new Response('Not an athlete deletion', { status: 400 });
	const client = createClient(
		Deno.env.get('SUPABASE_URL')!,
		Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
	);
	try {
		return Response.json({ removed: await removeOrphanedVideos(client, id) });
	} catch (error) {
		console.error(error);
		return new Response('Could not remove the videos', { status: 500 });
	}
});
