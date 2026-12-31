<script lang="ts">
	import '#lib/css/app.css';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { allBlocks } from '#lib/domain/training/program.ts';
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import Bell from '@lucide/svelte/icons/bell';
	import Menu from '@lucide/svelte/icons/menu';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import Play from '@lucide/svelte/icons/play';
	import CoachLinks from '#lib/components/account/CoachLinks.svelte';
	import CoachName from '#lib/components/account/CoachName.svelte';
	import DeleteAccount from '#lib/components/account/DeleteAccount.svelte';
	import LoginSettings from '#lib/components/account/LoginSettings.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Drawer from '#lib/components/ui/Drawer.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import ProfileSetup from '#lib/components/account/ProfileSetup.svelte';
	import SignIn from '#lib/components/account/SignIn.svelte';
	import Nav from '#lib/components/layout/Nav.svelte';
	import PullToRefresh from '#lib/components/layout/PullToRefresh.svelte';
	import NewPassword from '#lib/components/account/NewPassword.svelte';
	import ViewSwitcher from '#lib/components/layout/ViewSwitcher.svelte';
	import { consistency } from '#lib/domain/training/calc.ts';
	import { addDays, formatDate, today } from '#lib/domain/date.ts';
	import { athleteNews, coachNews } from '#lib/domain/coaching/news.ts';
	import type { Conflict } from '#lib/domain/sync/send.ts';
	import { changeKey, describeHidden } from '#lib/domain/sync/sync.ts';
	import { markSeen, seenSessions } from '#lib/state/seen.svelte.ts';
	import { setParam } from '#lib/utils/url.ts';
	import { pageItems, staggerIn } from '#lib/utils/motion.ts';
	import { NAV, TABS, initials, isActive } from '#lib/utils/nav.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { offDay, openWorkout, startWorkout } from '#lib/state/workout.svelte.ts';

	let { children }: { children: Snippet } = $props();

	const BACK_TO_DASHBOARD = ['/sessions', '/records'];

	let collapsed = $state(true);
	let drawer = $state(false);
	let notices = $state(false);
	let discarding = $state(false);
	let main = $state<HTMLElement>();
	let bell = $state<HTMLButtonElement>();
	let noticeArea = $state<HTMLElement>();
	// Derived, so that query changes (tabs, ranges) do not replay the entrance.
	const path = $derived(page.url.pathname);
	// Readable by anyone, signed in or not.
	const privacy = $derived(path === '/privacy');

	$effect(() => {
		if (main && path) return staggerIn(pageItems(main));
	});

	onMount(() => {
		collapsed = localStorage.getItem('ironlog:sidebar') !== 'open';
		store.load();
	});
	afterNavigate(({ from, to, type }) => {
		drawer = false;
		notices = false;
		// Tabs and filters only change the query, which is no reason to read everything again.
		// The first load ('enter') has no page to come from: `from.url` is null despite its type.
		// Reading it would throw, which stops SvelteKit from starting its router.
		if (type !== 'enter' && from?.url.pathname !== to?.url.pathname) void store.refresh();
	});

	// Once signed in the store has the invite, so it leaves the address and is not bookmarked.
	$effect(() => {
		if (store.account && page.url.searchParams.has('invite')) {
			setParam('invite', '');
		}
	});

	// Deep-reads the whole log, so any change anywhere is written back.
	$effect(() => {
		if (!store.ready) return;
		const data = JSON.stringify(store.workspace);
		const timer = setTimeout(() => store.save(data), 250);
		return () => clearTimeout(timer);
	});

	function toggle() {
		collapsed = !collapsed;
		localStorage.setItem('ironlog:sidebar', collapsed ? 'collapsed' : 'open');
	}

	const current = $derived(
		NAV.flatMap((g) => g.items).find((i) => isActive(i.href, page.url.pathname))
	);
	const detail = $derived.by(() => {
		if (!store.ready || !page.params.id) return '';
		const list =
			current?.href === '/blocks'
				? allBlocks(store.db.programs).map((b) => b.block)
				: current?.href === '/sessions'
					? store.db.sessions
					: store.db.competitions;
		return list.find((item) => item.id === page.params.id)?.name ?? '';
	});

	// Workouts repeat by name, so the date tells their tabs apart.
	const titled = $derived.by(() => {
		if (current?.href !== '/sessions') return detail;
		const session = store.db.sessions.find((s) => s.id === page.params.id);
		return session ? `${detail}, ${formatDate(session.date)}` : detail;
	});

	const openSession = $derived(
		store.ready ? store.db.sessions.find((s) => s.status === 'in_progress') : undefined
	);

	/** Everything unopened, including what is too far down to be listed. */
	// Only a coach's news names an athlete: opening it switches to them.
	type News = ReturnType<typeof athleteNews>[number] & { athleteId?: string };
	const news = $derived.by((): News[] => {
		if (!store.ready) return [];
		return store.isCoach
			? coachNews(store.workspace.athletes, seenSessions(), today())
			: athleteNews(store.workspace.activeId, store.db, seenSessions());
	});

	const notifications = $derived.by(() => {
		if (!store.ready) return [];
		const list: { text: string; href: string; athleteId?: string }[] = news
			.slice(0, 10)
			.map((item) => ({
				text: `${item.text}, ${formatDate(item.date)}`,
				href: `/sessions/${item.sessionId}`,
				athleteId: item.athleteId
			}));
		if (openSession) {
			list.push({
				text: `${openSession.name} is still in progress`,
				href: `/sessions/${openSession.id}`
			});
		}
		const { missed } = consistency(store.db, addDays(today(), -14), today());
		if (missed)
			list.push({ text: `${missed} missed in the last two weeks`, href: '/analytics#consistency' });
		for (const meet of store.db.competitions) {
			if (meet.status === 'upcoming' && meet.date >= today()) {
				list.push({
					text: `${meet.name} is on ${formatDate(meet.date)}`,
					href: `/competitions/${meet.id}`
				});
			}
		}
		return list;
	});

	const WHAT = {
		programs: 'Block',
		sessions: 'Workout',
		records: 'Record',
		competitions: 'Meet',
		custom_exercises: 'Exercise',
		profile: 'Profile',
		settings: 'Settings',
		training_max: 'Training maxes',
		velocity_tracking: 'Velocity tracking',
		comments: 'Comment'
	};

	/** Such as "Workout Primary squat of 26 Dec (Sam)". */
	function describe({ change }: Conflict) {
		const { athleteId, table, id, value } = change;
		const item = JSON.parse(value) as {
			name?: string;
			date?: string;
			blocks?: { name: string }[];
		};
		const what = WHAT[table === 'athletes' ? id : table];
		// A program's own name is never shown, so it goes by the blocks in it.
		const label = item.blocks?.map((b) => b.name).join(', ') || item.name;
		const name = table !== 'athletes' && label ? ` ${label}` : '';
		const date = item.date ? ` of ${formatDate(item.date)}` : '';
		const who = store.workspace.athletes.find((a) => a.id === athleteId)?.log.athlete.name;
		return `${what}${name}${date}${store.isCoach && who ? ` (${who})` : ''}`;
	}

	/** Reminders stay: they go when what they are about does. */
	function markAllRead() {
		markSeen(Object.fromEntries(news.map((item) => [item.key, item.signature])));
		// The button goes with the news, which would drop focus to the top of the page.
		bell?.focus();
	}

	function quickStart() {
		if (openSession) goto(`/sessions/${openSession.id}`);
		else if (store.next && !store.isCoach) startWorkout(store.next.dayId);
		else goto('/blocks');
	}
</script>

<!-- A modal drawer left open past the lg breakpoint would keep the desktop page inert. -->
<svelte:window
	onkeydown={(event) => {
		if (event.key !== 'Escape' || !notices) return;
		notices = false;
		bell?.focus();
	}}
	onpointerdown={(event) => {
		if (notices && !noticeArea?.contains(event.target as Node)) notices = false;
	}}
	onfocus={() => store.refresh()}
	ononline={() => (store.refresh({ force: true }), store.uploads.run())}
	onresize={() => matchMedia('(min-width: 64rem)').matches && (drawer = false)}
	onpagehide={() => store.persist()}
	onbeforeunload={(event) => {
		if (store.unsaved) event.preventDefault();
	}}
/>

<svelte:document
	onvisibilitychange={() =>
		document.visibilityState === 'visible' ? store.refresh() : store.persist()}
/>

<svelte:head>
	<title
		>{detail ? `${titled} | ` : ''}{current?.label ?? (privacy ? 'Privacy' : 'Not found')} | IRONLOG</title
	>
</svelte:head>

{#snippet unreadable()}
	{#if store.account?.role === 'coach' && store.unreadable.length}
		<p role="alert" class="bg-raised px-6 py-2 text-sm text-error">
			Could not load {store.unreadable.join(', ')}: the saved profile is invalid. Nothing was
			changed.
		</p>
	{/if}
{/snippet}

{#snippet invited()}
	{#if store.invitation}
		<div class="flex flex-wrap items-center gap-3 bg-raised px-6 py-2 text-sm">
			<p>
				Connect to <strong>{store.invitation.coach}</strong>? They will see your training log and
				videos, and can write your training blocks.
			</p>
			<button type="button" class="btn btn-primary" onclick={() => store.acceptInvite()}>
				Connect
			</button>
			<button type="button" class="btn" onclick={() => store.declineInvite()}> No thanks </button>
		</div>
	{/if}
	{#if store.notice}
		<div class="flex flex-wrap items-center gap-3 bg-raised px-6 py-2 text-sm">
			<p role="status">{store.notice}</p>
			<button type="button" class="btn" onclick={() => (store.notice = '')}> Dismiss </button>
		</div>
	{/if}
{/snippet}

{#if !store.ready && privacy}
	<main class="grid justify-items-center p-4 sm:p-6">
		{@render children()}
	</main>
{:else if !store.ready}
	<div class="grid min-h-svh content-center justify-items-center gap-3 p-6 text-center">
		{@render unreadable()}
		{@render invited()}
		{#if store.gate === 'sign-in'}
			<SignIn />
		{:else if store.gate === 'new-password'}
			<NewPassword />
		{:else if store.gate === 'set-up'}
			<ProfileSetup />
		{:else if store.gate === 'no-athletes'}
			<!-- There is no Profile page yet, and the invite link shows this name. -->
			<CoachName />
			<CoachLinks />
		{:else if store.error}
			<p role="alert">{store.error}</p>
			{#if store.remote}
				<button type="button" class="btn" onclick={() => store.load()}>Try again</button>
			{:else}
				<p class="text-soft">Restoring the sample data replaces what is stored in this browser.</p>
				<button type="button" class="btn" onclick={() => store.reset()}>Restore sample data</button>
			{/if}
		{:else}
			<p class="text-soft" role="status">Loading your training log</p>
		{/if}
		{#if store.account && (store.gate === 'set-up' || store.gate === 'no-athletes' || store.error)}
			<button type="button" class="btn" onclick={() => store.signOut()}>Sign out</button>
		{/if}
		<!-- There is no Settings page yet, so what it holds for the account is here. -->
		{#if store.gate === 'no-athletes'}
			<LoginSettings />
		{/if}
		{#if store.gate === 'set-up' || store.gate === 'no-athletes'}
			<DeleteAccount />
		{/if}
	</div>
{:else}
	<a href="#main" class="btn btn-primary sr-only z-20 focus:not-sr-only focus:fixed focus:m-2">
		Skip to content
	</a>
	<div class="flex min-h-svh">
		<aside
			class="sticky top-0 hidden h-svh shrink-0 flex-col gap-4 overflow-hidden bg-sidebar p-3 transition-[width] duration-200 ease-in-out lg:flex {collapsed
				? 'w-16'
				: 'w-60'}"
		>
			<div class="flex items-center justify-between">
				{#if !collapsed}
					<a
						href="/"
						class="px-1.5 font-semibold tracking-tight whitespace-nowrap"
						aria-label="IRONLOG home"
					>
						IRON<span class="text-accent">LOG</span>
					</a>
				{/if}
				<button
					type="button"
					class="btn btn-ghost btn-icon"
					aria-expanded={!collapsed}
					aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					onclick={toggle}
				>
					<PanelLeft size={16} />
				</button>
			</div>
			<Nav {collapsed} />
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			<header
				class="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-paper px-3 py-1 sm:px-6 sm:py-2.5"
			>
				<button
					type="button"
					class="btn btn-ghost btn-icon lg:hidden"
					aria-label="Open menu"
					aria-expanded={drawer}
					onclick={() => (drawer = true)}
				>
					<Menu size={18} />
				</button>
				<!-- Pages the tab bar does not reach. An installed app has no browser back button. -->
				{#if BACK_TO_DASHBOARD.includes(page.url.pathname)}
					<a href="/" class="btn btn-ghost px-2 lg:hidden">
						<ArrowLeft size={16} aria-hidden="true" />Dashboard
					</a>
				{/if}
				<div class="min-w-0 flex-1">
					{#if detail && current}
						<nav
							aria-label="Breadcrumb"
							class="flex gap-1.5 text-[0.8125rem] whitespace-nowrap text-soft"
						>
							<!-- /blocks is the current block, so the way back up is the list of them. -->
							<a
								href={current.href === '/blocks' ? '/blocks/overview' : current.href}
								class="hover:text-ink"
							>
								{current.label}
							</a>
							<span aria-hidden="true" class={[current.href === '/sessions' && 'max-sm:hidden']}>
								/
							</span>
						</nav>
						<!-- A phone already has the workout's name in the heading right below. -->
						<p
							class={[
								'truncate text-sm font-medium',
								current.href === '/sessions' && 'max-sm:hidden'
							]}
						>
							{detail}
						</p>
					{/if}
				</div>
				<div
					bind:this={noticeArea}
					class="relative"
					onfocusout={(event) => {
						// No target when a pressed button is removed, which is not leaving the panel.
						const next = event.relatedTarget as Node | null;
						if (next && !event.currentTarget.contains(next)) notices = false;
					}}
				>
					<button
						bind:this={bell}
						type="button"
						class="btn btn-ghost btn-icon"
						aria-expanded={notices}
						aria-label="Notifications, {notifications.length}"
						onclick={() => (notices = !notices)}
					>
						<Bell size={18} />
						{#if notifications.length}
							<span class="-mt-3 -ml-2 text-xs text-ink">{notifications.length}</span>
						{/if}
					</button>
					{#if notices}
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
								{#each notifications as notice (`${notice.athleteId} ${notice.href} ${notice.text}`)}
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
				<a href="/profile" class="btn btn-ghost btn-icon max-sm:hidden" aria-label="Profile">
					<span class="grid size-7 place-items-center rounded-full bg-raised text-xs">
						{initials(store.db.athlete.name)}
					</span>
				</a>
				<!-- On the open workout's own page this would only reopen what is already on screen. -->
				{#if !store.isCoach && page.url.pathname !== `/sessions/${openSession?.id}`}
					<button type="button" class="btn btn-primary" onclick={quickStart}>
						<Play size={16} aria-hidden="true" />
						<span class="max-sm:sr-only">{openSession ? 'Resume workout' : 'Start workout'}</span>
					</button>
				{/if}
			</header>

			<!-- Without an account the log is only in this browser, so there is nothing to fetch. -->
			{#if store.remote}
				<PullToRefresh onrefresh={() => store.refresh({ force: true })} />
			{/if}

			<ViewSwitcher />

			{@render unreadable()}
			{@render invited()}

			{#if store.hidden.length}
				<div role="alert" class="bg-raised px-6 py-2 text-sm text-warning">
					{#each store.hidden as entry (entry.athleteId)}
						<p>
							{store.isCoach ? `${entry.name}: ` : ''}{describeHidden(entry.counts)} cannot be shown or
							exported because the saved data is invalid. Nothing was deleted.
						</p>
					{/each}
				</div>
			{/if}

			{#if store.offline}
				<p role="status" class="bg-raised px-6 py-2 text-sm text-warning">
					Not connected. This is what this device last loaded. Changes are sent once it connects.
				</p>
			{/if}

			{#if store.conflicts.length}
				<ul class="grid gap-2 bg-raised px-6 py-2 text-sm" aria-label="Edited elsewhere">
					{#each store.conflicts as conflict (changeKey(conflict.change))}
						<li class="flex flex-wrap items-center gap-2">
							<p role="alert" class="text-warning">
								{describe(conflict)} was also changed elsewhere, in the same place.
							</p>
							<button type="button" class="btn" onclick={() => store.keepMine(conflict)}>
								Keep mine
							</button>
							<button type="button" class="btn" onclick={() => store.useTheirs(conflict)}>
								Use theirs
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if store.uploads.list.length}
				{const failed = $derived(store.uploads.list.filter((u) => u.problem))}
				{const waiting = $derived(store.uploads.list.length - failed.length)}
				<div class="grid gap-2 bg-raised px-6 py-2 text-sm">
					{#if waiting}
						<p role="status" class="text-soft">
							{waiting === 1 ? '1 video is' : `${waiting} videos are`} waiting to upload. Kept on this
							device.
						</p>
					{/if}
					{#each failed as upload (upload.id)}
						<div class="flex flex-wrap items-center gap-3">
							<p role="alert" class="text-error">{upload.video.name}: {upload.problem}</p>
							<button type="button" class="btn" onclick={() => store.uploads.discard(upload.id)}>
								Discard<span class="sr-only">&nbsp;{upload.video.name}</span>
							</button>
						</div>
					{/each}
				</div>
			{/if}

			{#if store.error}
				<div class="flex flex-wrap items-center gap-3 bg-raised px-6 py-2 text-sm">
					<p role="alert" class="text-error">{store.error}</p>
					{#if store.refused.length}
						<button type="button" class="btn" onclick={() => (discarding = true)}>Discard</button>
					{/if}
				</div>
			{/if}

			<main
				bind:this={main}
				id="main"
				class="grid w-full flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 p-3 sm:gap-4 sm:p-6"
			>
				<!-- Pages start over for another athlete, so no form or dialog carries across. -->
				{#key `${store.workspace.role}:${store.workspace.activeId}`}
					{#if current?.coachOnly && !store.isCoach}
						<Empty title="Only a coach sees this page.">
							<a href="/" class="btn">Dashboard</a>
						</Empty>
					{:else}
						{@render children()}
					{/if}
				{/key}
			</main>

			<nav
				aria-label="Tabs"
				class="sticky bottom-0 z-10 grid grid-cols-4 border-t border-line bg-sidebar pb-(--tabs-pad) lg:hidden"
			>
				{#each TABS as tab (tab.href)}
					<a
						href={tab.to}
						aria-current={isActive(tab.href, page.url.pathname) ? 'page' : undefined}
						class="grid min-h-14 place-content-center justify-items-center gap-1 text-xs text-soft aria-[current=page]:text-accent"
					>
						<tab.icon size={20} aria-hidden="true" />{tab.label}
					</a>
				{/each}
			</nav>
		</div>
	</div>

	<Confirm
		bind:open={discarding}
		title="Discard what the server refused?"
		body="Those changes are removed from this device and the saved version comes back. This cannot be undone."
		action="Discard"
		danger
		onconfirm={() => store.discardRefused()}
	/>

	<Confirm
		bind:open={offDay.open}
		title={offDay.title}
		body={offDay.body}
		action={offDay.action}
		onconfirm={() => openWorkout(offDay.dayId)}
	/>

	<Drawer bind:open={drawer}>
		<Nav onnavigate={() => (drawer = false)} />
	</Drawer>
{/if}
