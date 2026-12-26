/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true" />
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { base, build, files, version } from '$service-worker';

/** Keeps the app's own files, so that it opens without a connection. The log is not cached here. */
const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `app-${version}`;
/** The one page: rendering is client-only, so every address is served by it. */
const PAGE = `${base}/`;
/** The public environment, which the app asks for as it starts. */
const ENV = `${base}/_app/env.js`;
const ASSETS = new Set([...build, ...files]);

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

/** The server's answer when it gives one, so that a new release shows; otherwise the kept copy. */
async function fresh(request: Request, key: string) {
	try {
		return await fetch(request);
	} catch (error) {
		const kept = await caches.match(key, { cacheName: CACHE });
		if (kept) return kept;
		throw error;
	}
}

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
