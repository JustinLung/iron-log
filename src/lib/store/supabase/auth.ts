/** The signed-in person's own login. Only used when `supabase` is configured. */
import { supabase } from './supabase';

export async function currentEmail() {
	const { data } = await supabase!.auth.getSession();
	return data.session?.user.email ?? '';
}

/**
 * Asked again before anything that could lose someone their account, as a device can be left
 * signed in. Returns what is wrong, or an empty string.
 */
export async function checkPassword(password: string) {
	const email = await currentEmail();
	const { error } = await supabase!.auth.signInWithPassword({ email, password });
	if (!error) return '';
	return error.code === 'invalid_credentials' ? 'That password is not right.' : error.message;
}
