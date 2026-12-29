import { redirect } from '@sveltejs/kit';

/** Where the list of programs used to be, for bookmarks and links already sent. */
export function load() {
	redirect(308, '/blocks/overview');
}
