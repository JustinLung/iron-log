import svg from '@poppanator/sveltekit-svg';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// One cached page serves every address offline, so its links cannot be relative.
			paths: { relative: false }
		}),
		// SVGO off: it drops stroke-width where the stroke is only set by the caller.
		svg({ includePaths: ['src/lib/icons/'], svgoOptions: false })
	]
});
