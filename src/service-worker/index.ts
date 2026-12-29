import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { answerOrKept } from '../lib/domain/sync/fresh.ts';

/** Keeps the app's own files, so that it opens without a connection. The log is not cached here. */
const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `app-${version}`;
/** The worker sits at the app's root, so relative paths hold under any base path. */
const pathOf = (path: string) => new URL(path, location.href).pathname;
/** The one page: rendering is client-only, so every address is served by it. */
const PAGE = pathOf('./');
/** The public environment, which the app asks for as it starts. */
const ENV = pathOf('_app/env.js');
const ASSETS = new Set([...immutable, ...assets].map(({ path }) => pathOf(path)));

worker.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...ASSETS, PAGE, ENV])));
});

worker.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			// Only older releases: the log's copy has a cache of its own.
			for (const key of keys) {
				if (key.startsWith('app-') && key !== CACHE) await caches.delete(key);
			}
		})
	);
});

/** How long to wait for the server before opening from the kept copy. */
const SLOW_MS = 1000;

/** The server's answer when it gives one in time, so that a new release shows. */
const fresh = (request: Request, key: string) =>
	answerOrKept(fetch(request), () => caches.match(key, { cacheName: CACHE }), SLOW_MS);

worker.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	// Only the app's own files: requests to the database go straight through.
	if (request.method !== 'GET' || url.origin !== location.origin) return;
	if (ASSETS.has(url.pathname)) {
		event.respondWith(
			caches.match(url.pathname, { cacheName: CACHE }).then((kept) => kept ?? fetch(request))
		);
	} else if (url.pathname === ENV) event.respondWith(fresh(request, ENV));
	else if (request.mode === 'navigate') event.respondWith(fresh(request, PAGE));
});
