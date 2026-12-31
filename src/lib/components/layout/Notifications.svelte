<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import Bell from '@lucide/svelte/icons/bell';
	import { athleteNews, coachNews } from '#lib/domain/coaching/news.ts';
	import { notices } from '#lib/domain/coaching/notices.ts';
	import { today } from '#lib/domain/date.ts';
	import { markSeen, seenSessions } from '#lib/state/seen.svelte.ts';
	import { store } from '#lib/store/db.svelte.ts';

	let open = $state(false);
	let bell = $state<HTMLButtonElement>();
	let noticeArea = $state<HTMLElement>();

	/** Everything unopened, including what is too far down to be listed. */
	const news = $derived(
		store.isCoach
			? coachNews(store.workspace.athletes, seenSessions(), today())
			: athleteNews(store.workspace.activeId, store.db, seenSessions())
	);
	const list = $derived(notices(news, store.db, today()));

	afterNavigate(() => {
		open = false;
	});

	/** Reminders stay: they go when what they are about does. */
	function markAllRead() {
		markSeen(Object.fromEntries(news.map((item) => [item.key, item.signature])));
		// The button goes with the news, which would drop focus to the top of the page.
		bell?.focus();
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key !== 'Escape' || !open) return;
		open = false;
		bell?.focus();
	}}
	onpointerdown={(event) => {
		if (open && !noticeArea?.contains(event.target as Node)) open = false;
	}}
/>

<div
	bind:this={noticeArea}
	class="relative"
	onfocusout={(event) => {
		// No target when a pressed button is removed, which is not leaving the panel.
		const next = event.relatedTarget as Node | null;
		if (next && !event.currentTarget.contains(next)) open = false;
	}}
>
	<button
		bind:this={bell}
		type="button"
		class="btn btn-ghost btn-icon"
		aria-expanded={open}
		aria-label="Notifications, {list.length}"
		onclick={() => (open = !open)}
	>
		<Bell size={18} />
		{#if list.length}
			<span class="-mt-3 -ml-2 text-xs text-ink">{list.length}</span>
		{/if}
	</button>
	{#if open}
		<div
			class="absolute right-0 mt-2 max-h-[70svh] w-72 max-w-[80vw] overflow-y-auto rounded-panel border border-line bg-raised p-1.5 text-sm max-sm:-right-24"
		>
			{#if news.length}
				<div class="flex justify-end border-b border-line pb-1.5">
					<button type="button" class="btn" onclick={markAllRead}> Mark all read </button>
				</div>
			{/if}
			<ul>
				<!-- Two sessions can share a name and date, and one session can have two notices. -->
				{#each list as notice (`${notice.athleteId} ${notice.href} ${notice.text}`)}
					<li>
						<a
							href={notice.href}
							class="block rounded-control p-2.5 hover:bg-card"
							onclick={() => notice.athleteId && store.select(notice.athleteId)}
						>
							{notice.text}
						</a>
					</li>
				{:else}
					<li class="p-2.5 text-soft">Nothing needs your attention.</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
