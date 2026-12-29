<script lang="ts">
	import LogOut from '@lucide/svelte/icons/log-out';
	import { page } from '$app/state';
	import { store } from '#lib/store/db.svelte.ts';
	import { NAV, initials, isActive } from '#lib/utils/nav.ts';

	let { collapsed = false, onnavigate }: { collapsed?: boolean; onnavigate?: () => void } =
		$props();

	const groups = $derived(
		NAV.map((g) => ({ ...g, items: g.items.filter((i) => store.isCoach || !i.coachOnly) })).filter(
			(g) => g.items.length
		)
	);
</script>

<nav aria-label="Main" class="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto">
	{#each groups as group (group.title)}
		<div class="grid gap-0.5">
			<p
				class={[
					'px-2.5 text-[0.8125rem] whitespace-nowrap text-soft transition-opacity duration-200',
					collapsed ? 'h-2 overflow-hidden opacity-0' : 'pb-2'
				]}
			>
				{group.title}
			</p>
			{#each group.items as item (item.href)}
				{const active = $derived(isActive(item.href, page.url.pathname))}
				<a
					href={item.href}
					onclick={onnavigate}
					aria-current={active ? 'page' : undefined}
					aria-label={collapsed ? item.label : undefined}
					title={collapsed ? item.label : undefined}
					class="flex min-h-9 items-center gap-3 rounded-control px-2.5 text-sm text-soft transition-colors hover:bg-raised hover:text-ink aria-[current=page]:bg-raised aria-[current=page]:text-accent"
				>
					<item.icon size={16} class="shrink-0" aria-hidden="true" />
					<span
						class={[
							'whitespace-nowrap transition-opacity duration-200',
							{ 'opacity-0': collapsed }
						]}
						aria-hidden={collapsed}
					>
						{item.label}
					</span>
				</a>
			{/each}
		</div>
	{/each}
</nav>

<div class="grid shrink-0 gap-0.5">
	<a
		href="/profile"
		onclick={onnavigate}
		class="flex min-h-11 items-center gap-3 overflow-hidden rounded-control px-1 hover:bg-raised"
		aria-label="Profile: {store.db.athlete.name}"
	>
		<span class="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-xs">
			{initials(store.db.athlete.name)}
		</span>
		<span
			class={[
				'min-w-0 text-sm leading-tight whitespace-nowrap transition-opacity duration-200',
				{ 'opacity-0': collapsed }
			]}
			aria-hidden={collapsed}
		>
			<span class="block truncate">{store.db.athlete.name}</span>
			<span class="block text-[0.8125rem] text-soft">{store.db.athlete.weightClass} class</span>
		</span>
	</a>

	<!-- Without a Supabase project there is no session to end. -->
	{#if store.remote}
		<button
			type="button"
			class="flex min-h-9 shrink-0 cursor-pointer items-center gap-3 overflow-hidden rounded-control px-2.5 text-sm text-soft transition-colors hover:bg-raised hover:text-ink"
			aria-label={collapsed ? 'Sign out' : undefined}
			title={collapsed ? 'Sign out' : undefined}
			onclick={() => {
				// Closes the mobile drawer, which would hide the "not saved yet" warning.
				onnavigate?.();
				store.signOut();
			}}
		>
			<LogOut size={16} class="shrink-0" aria-hidden="true" />
			<span
				class={['whitespace-nowrap transition-opacity duration-200', { 'opacity-0': collapsed }]}
				aria-hidden={collapsed}
			>
				Sign out
			</span>
		</button>
	{/if}
</div>
