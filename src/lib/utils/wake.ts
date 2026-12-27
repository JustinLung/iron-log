/** Keeps the screen on until the returned function is called. Does nothing where unsupported. */
export function keepAwake() {
	let lock: WakeLockSentinel | undefined;
	let stopped = false;
	async function request() {
		if (document.visibilityState !== 'visible') return;
		try {
			const next = await navigator.wakeLock?.request('screen');
			if (stopped) await next?.release();
			else lock = next;
		} catch {
			// Refused, for instance on a low battery. The screen dims as usual.
		}
	}
	// The browser drops the lock whenever the page is hidden.
	document.addEventListener('visibilitychange', request);
	void request();
	return () => {
		stopped = true;
		document.removeEventListener('visibilitychange', request);
		void lock?.release();
	};
}
