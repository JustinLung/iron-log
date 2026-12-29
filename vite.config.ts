import svg from '@poppanator/sveltekit-svg';
import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { storageHost } from './src/lib/domain/video/storage-host.ts';

/** The configured project only: a wildcard would let injected code send data to any Supabase project. */
function supabaseOrigins(mode: string): `${string}.${string}`[] {
	const url = loadEnv(mode, process.cwd(), 'PUBLIC_').PUBLIC_SUPABASE_URL;
	if (!url) return [];
	const origins = [new URL(url).origin, storageHost(url).origin];
	return [...new Set(origins)] as `${string}.${string}`[];
}

export default defineConfig(({ mode }) => ({
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Pinned, so that the build does not depend on the Node version of the machine making it.
			// Frankfurt, near the people who use it; the default is in the US.
			adapter: adapter({ runtime: 'nodejs24.x', regions: ['fra1'] }),
			// One cached page serves every address offline, so its links cannot be relative.
			paths: { relative: false },
			// Read when building, so a change of project needs a new build. The other security
			// headers, which static files need too, are in vercel.json.
			csp: {
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					// Chart tooltips and app.html use style attributes.
					'style-src-attr': ['unsafe-inline'],
					'img-src': ['self', 'data:'],
					'connect-src': ['self', ...supabaseOrigins(mode)],
					'media-src': ['self', 'blob:', ...supabaseOrigins(mode)],
					// The video converter starts its workers from blob: addresses.
					'worker-src': ['self', 'blob:'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		}),
		// SVGO off: it drops stroke-width where the stroke is only set by the caller.
		svg({ includePaths: ['src/lib/icons/'], svgoOptions: false })
	]
}));
