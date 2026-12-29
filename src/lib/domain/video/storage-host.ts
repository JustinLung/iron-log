/** Supabase serves large uploads from a separate host. Also read by the CSP in vite.config.ts. */
export function storageHost(supabaseUrl: string): URL {
	const url = new URL(supabaseUrl);
	url.hostname = url.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co');
	return url;
}
