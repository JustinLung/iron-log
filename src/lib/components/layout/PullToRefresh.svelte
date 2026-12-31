<!-- Drag down from the top of a page to read the log again. An installed app has no reload button. -->
<script lang="ts">
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import type { Refreshed } from '#lib/store/db.svelte.ts';

	let { onrefresh }: { onrefresh: () => Promise<Refreshed> } = $props();

	/** How far the spinner has to come down to count, and the furthest it goes. In pixels. */
	const TRIGGER = 64;
	const MAX = 96;
	/** Long enough to see that the pull was taken, when the answer is immediate. */
	const SHOWN_MS = 500;
	const MESSAGE_MS = 3000;

	let distance = $state(0);
	let dragging = $state(false);
	let refreshing = $state(false);
	let message = $state('');
	let start: { x: number; y: number } | undefined;

	$effect(() => {
		if (!message) return;
		const timer = setTimeout(() => (message = ''), MESSAGE_MS);
		return () => clearTimeout(timer);
	});

	function cancel() {
		start = undefined;
		dragging = false;
		if (!refreshing) distance = 0;
	}

	function begin(event: TouchEvent) {
		cancel();
		if (refreshing || event.touches.length !== 1 || window.scrollY > 0) return;
		const target = event.target as Element;
		// Dialogs and the header's panel scroll by themselves, and a drag in a field selects text.
		if (!target.closest('main') || target.closest('dialog, input, textarea, select')) return;
		// So does a list that has been scrolled down: dragging it goes back up.
		for (let el: Element | null = target; el; el = el.parentElement) {
			if (el.scrollTop > 0) return;
		}
		start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
	}

	function move(event: TouchEvent) {
		if (!start) return;
		if (event.touches.length !== 1 || window.scrollY > 0) return cancel();
		const x = event.touches[0].clientX - start.x;
		const y = event.touches[0].clientY - start.y;
		// A sideways or upward start is a scroll, and stays one.
		if (!dragging) {
			if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
			if (y <= Math.abs(x)) return cancel();
			dragging = true;
			message = '';
		}
		distance = Math.max(0, Math.min(MAX, y / 2));
	}

	async function end() {
		const pulled = dragging && distance >= TRIGGER;
		cancel();
		if (!pulled) return;
		refreshing = true;
		distance = TRIGGER;
		const [outcome] = await Promise.all([
			onrefresh(),
			new Promise((resolve) => setTimeout(resolve, SHOWN_MS))
		]);
		refreshing = false;
		distance = 0;
		if (outcome === 'read') return;
		message =
			outcome === 'failed'
				? 'Could not refresh. Check your connection.'
				: 'Not refreshed: something is still being edited or saved.';
	}
</script>

<!-- Listening passively: the page scrolls as it always does, and this only watches. -->
<svelte:window ontouchstart={begin} ontouchmove={move} ontouchend={end} ontouchcancel={cancel} />

<div class="pointer-events-none fixed inset-x-0 top-(--header-h) z-[5] grid justify-items-center">
	<div
		data-testid="pull-indicator"
		class={[
			'absolute -top-10 grid size-9 place-items-center rounded-full border border-line bg-raised',
			!dragging && 'transition-[transform,opacity] duration-200'
		]}
		style:transform="translateY({distance}px)"
		style:opacity={Math.min(1, distance / TRIGGER)}
		aria-hidden="true"
	>
		<span style:transform="rotate({refreshing ? 0 : distance * 4}deg)">
			<RefreshCw
				size={16}
				class={[
					distance >= TRIGGER ? 'text-accent' : 'text-soft',
					refreshing && 'motion-safe:animate-spin'
				]}
			/>
		</span>
	</div>
	<p
		role="status"
		class={[
			message ? 'mt-2 rounded-control border border-line bg-raised px-3 py-1.5 text-sm' : 'sr-only'
		]}
	>
		{refreshing ? 'Refreshing' : message}
	</p>
</div>
