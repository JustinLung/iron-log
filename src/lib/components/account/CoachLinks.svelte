<script lang="ts">
	import { untrack } from 'svelte';
	import Confirm from '$lib/components/ui/Confirm.svelte';
	import { inviteLink } from '$lib/domain/invite';
	import { store } from '$lib/store/db.svelte';
	import {
		acceptLink,
		noFunction,
		readInvite,
		readLinks,
		removeLink,
		type Link
	} from '$lib/store/remote';

	/**
	 * The coach hands out their invite link here, and an athlete who opens it is asked to connect.
	 * Either side can end that.
	 */
	// `bare` is for a dialog, which brings its own box and title.
	let { bare = false }: { bare?: boolean } = $props();
	let links = $state<Link[]>([]);
	let invite = $state('');
	let failure = $state('');
	let message = $state('');
	let ending = $state<Link>();
	let confirming = $state(false);
	let resetting = $state(false);

	const coach = $derived(store.account?.role === 'coach');

	// A coach's accepted athletes are already listed as athletes. Requests from before invite
	// links can still be waiting.
	const listed = $derived(coach ? links.filter((l) => !l.accepted) : links);

	async function attempt(work: () => Promise<unknown> = async () => {}) {
		failure = message = '';
		try {
			await work();
			links = await readLinks(store.account!);
		} catch {
			failure = 'That did not work. Check your connection and try again.';
		}
	}

	async function makeLink(reset = false) {
		if (reset) message = '';
		if (reset || !invite) failure = '';
		try {
			invite = inviteLink(location.origin, await readInvite(reset));
			if (reset) message = 'New link made. The old one no longer works.';
		} catch (error) {
			failure = noFunction(error)
				? 'Invite links need database migration 0006.'
				: 'Your invite link could not be loaded. Check your connection and try again.';
		}
	}

	function retry() {
		failure = message = '';
		void makeLink();
	}

	// Read again when an invite has just connected you, which can be after this appeared.
	$effect(() => {
		void store.joined;
		// `attempt` goes first, as it clears the last failure.
		untrack(() => void Promise.all([attempt(), coach && makeLink()]));
	});

	async function copy() {
		failure = message = '';
		try {
			await navigator.clipboard.writeText(invite);
			message = 'Link copied.';
		} catch {
			failure = 'Could not copy. Select the link and copy it yourself.';
		}
	}

	const accept = (link: Link) =>
		attempt(async () => {
			await acceptLink(link);
			await store.loadRemote();
		});

	const end = () =>
		attempt(async () => {
			await removeLink(ending!);
			await store.loadRemote();
		});
</script>

<section
	class={['grid w-full gap-3 text-left', !bare && 'panel max-w-2xl']}
	aria-labelledby="coach-links"
>
	<h2 id="coach-links" class={[bare && 'sr-only']}>{coach ? 'Invite athletes' : 'Your coach'}</h2>
	{#if coach}
		<p class="text-sm text-soft">
			Send this link to your athletes. Whoever opens it and signs in can connect to you, so only
			send it to people you coach.
		</p>
		{#if invite}
			<div class="flex flex-wrap items-end gap-2">
				<label class="field grow">
					Your invite link<input
						class="input"
						readonly
						value={invite}
						onfocus={(e) => e.currentTarget.select()}
					/>
				</label>
				<button type="button" class="btn btn-primary" onclick={copy}>Copy link</button>
			</div>
		{:else if failure}
			<button type="button" class="btn justify-self-start" onclick={retry}>Try again</button>
		{/if}
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn" onclick={() => store.loadRemote()}>Refresh athletes</button>
			{#if invite}
				<button type="button" class="btn btn-ghost" onclick={() => (resetting = true)}>
					New link
				</button>
			{/if}
		</div>
		{#if listed.length}
			<h3>Athlete requests</h3>
		{/if}
	{/if}
	<ul class="grid gap-2">
		{#each listed as link (`${link.coachId}:${link.athleteId}`)}
			<li class="flex flex-wrap items-center justify-between gap-2">
				{#if coach}
					<span>{link.name} <span class="text-sm text-soft">waiting</span></span>
					<span class="flex gap-2">
						<button type="button" class="btn btn-primary" onclick={() => accept(link)}>
							Accept<span class="sr-only">&nbsp;{link.name}</span>
						</button>
						<button
							type="button"
							class="btn btn-ghost"
							onclick={() => ((ending = link), (confirming = true))}
						>
							Remove<span class="sr-only">&nbsp;{link.name}</span>
						</button>
					</span>
				{:else}
					<span>
						{#if link.accepted}
							You are connected to <strong>{link.name}</strong>.
						{:else}
							Waiting for <strong>{link.name}</strong> to accept.
						{/if}
					</span>
					<button
						type="button"
						class="btn btn-ghost"
						onclick={() => ((ending = link), (confirming = true))}
					>
						{link.accepted ? 'Disconnect' : 'Withdraw'}<span class="sr-only">
							&nbsp;{link.name}
						</span>
					</button>
				{/if}
			</li>
		{:else}
			{#if !coach}
				<li class="text-soft">Not connected to a coach.</li>
			{/if}
		{/each}
	</ul>
	{#if !coach}
		<p class="text-sm text-soft">To connect, open the invite link your coach sends you.</p>
	{/if}
	<p role="alert" class="text-sm text-error">{failure}</p>
	<p role="status" class="text-sm text-success">{message}</p>
</section>

<Confirm
	bind:open={confirming}
	title="{coach
		? 'Remove'
		: ending?.accepted
			? 'Disconnect from'
			: 'Withdraw request to'} {ending?.name}?"
	body={coach
		? "You stop seeing this athlete's log and videos. Nothing logged is deleted."
		: 'This coach can no longer see your log and videos. Nothing logged is deleted.'}
	action={coach ? 'Remove' : ending?.accepted ? 'Disconnect' : 'Withdraw'}
	danger
	onconfirm={end}
/>

<Confirm
	bind:open={resetting}
	title="Make a new invite link?"
	body="The current link stops working, also for athletes who have not used it yet. Connected athletes stay connected."
	action="New link"
	onconfirm={() => makeLink(true)}
/>
