/**
 * Lets `node --test` load the store: resolves `#lib`, compiles the runes in `.svelte.ts` files and
 * puts a fake database, storage and browser behind it.
 */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';

const LIB = new URL('../', import.meta.url);
/** Modules that talk to the outside, replaced by the fakes. */
const FAKED = ['remote', 'supabase', 'offline', 'videos', 'queue', 'seen.svelte'];

const found = (url: URL) =>
	['', '.ts']
		.map((end) => new URL(url.href + end))
		.find((u) => /\.\w+$/.test(u.pathname) && existsSync(u));

registerHooks({
	resolve(specifier, context, next) {
		const bare = specifier.replace(/\.ts$/, '');
		const fake = FAKED.find((name) => bare.endsWith(`/${name}`));
		if (fake && context.parentURL?.startsWith(LIB.href)) {
			return { url: new URL('./fakes.ts', import.meta.url).href, shortCircuit: true };
		}
		const base = specifier.startsWith('#lib/')
			? new URL(specifier.slice(5), LIB)
			: specifier.startsWith('.') && context.parentURL
				? new URL(specifier, context.parentURL)
				: undefined;
		const url = base && found(base);
		return url ? { url: url.href, shortCircuit: true } : next(specifier, context);
	},
	load(url, context, next) {
		if (url.endsWith('.json')) {
			const json = readFileSync(new URL(url), 'utf8');
			return { format: 'module', source: `export default ${json}`, shortCircuit: true };
		}
		const { pathname } = new URL(url);
		if (!pathname.endsWith('.svelte.ts')) return next(url, context);
		const code = stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'));
		const { js } = compileModule(code, { filename: pathname, generate: 'client' });
		return { format: 'module', source: js.code, shortCircuit: true };
	}
});
