<!-- Signed out or still loading, only the account's own banners show. -->
<script lang="ts">
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import { formatDate } from '#lib/domain/date.ts';
	import type { Conflict } from '#lib/domain/sync/send.ts';
	import { changeKey, describeHidden } from '#lib/domain/sync/sync.ts';
	import { store } from '#lib/store/db.svelte.ts';

	let discarding = $state(false);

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
</script>

{#if store.account?.role === 'coach' && store.unreadable.length}
	<p role="alert" class="bg-raised px-6 py-2 text-sm text-error">
		Could not load {store.unreadable.join(', ')}: the saved profile is invalid. Nothing was changed.
	</p>
{/if}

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

{#if store.ready}
	{#if store.hidden.length}
		<div role="alert" class="bg-raised px-6 py-2 text-sm text-warning">
			{#each store.hidden as entry (entry.athleteId)}
				<p>
					{store.isCoach ? `${entry.name}: ` : ''}{describeHidden(entry.counts)} cannot be shown or exported
					because the saved data is invalid. Nothing was deleted.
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
					{waiting === 1 ? '1 video is' : `${waiting} videos are`} waiting to upload. Kept on this device.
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

	<Confirm
		bind:open={discarding}
		title="Discard what the server refused?"
		body="Those changes are removed from this device and the saved version comes back. This cannot be undone."
		action="Discard"
		danger
		onconfirm={() => store.discardRefused()}
	/>
{/if}
