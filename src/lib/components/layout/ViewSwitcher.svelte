<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import type { Role } from '#lib/domain/workspace.ts';
	import { NAV, isActive } from '#lib/utils/nav.ts';
	import { store } from '#lib/store/db.svelte.ts';

	const ROLES = [
		['coach', 'Coach'],
		['athlete', 'Athlete']
	] as const;

	/** A detail page belongs to one athlete, and some pages only to the coach. */
	async function leave(role: Role) {
		const path = page.url.pathname;
		const coachOnly = NAV.flatMap((g) => g.items).some(
			(i) => i.coachOnly && isActive(i.href, path)
		);
		if (role === 'athlete' && coachOnly) await goto('/');
		else if (page.params.id) await goto(`/${path.split('/')[1]}`);
	}

	async function viewAs(role: Role) {
		await leave(role);
		store.viewAs(role);
	}

	async function select(id: string) {
		await leave(store.workspace.role);
		store.select(id);
	}
</script>

<!-- Signed in, only a coach has anything to choose here: whose log to look at. -->
{#if !store.remote || store.isCoach}
	<div
		class="flex items-center justify-between gap-3 border-b border-line bg-sidebar px-3 py-1 sm:py-2 sm:justify-start sm:gap-6 sm:px-6"
	>
		{#if !store.remote}
			<!-- Stands in for signing in while there is no Supabase project. -->
			<div class="flex items-center gap-2 text-sm text-soft">
				<span class="max-sm:hidden" aria-hidden="true">Preview as</span>
				<Segmented
					label="Preview as"
					value={store.workspace.role}
					options={ROLES}
					onchange={viewAs}
				/>
			</div>
		{/if}
		<label class="flex min-w-0 items-center gap-2 text-sm text-soft">
			<span class="whitespace-nowrap max-sm:sr-only">
				{store.isCoach ? 'Athlete' : 'Signed in as'}
			</span>
			<select
				class="input min-h-9 w-auto max-w-48 py-1"
				value={store.workspace.activeId}
				onchange={(e) => select(e.currentTarget.value)}
			>
				{#each store.workspace.athletes as athlete (athlete.id)}
					<option value={athlete.id}>{athlete.log.athlete.name}</option>
				{/each}
			</select>
		</label>
	</div>
{/if}
