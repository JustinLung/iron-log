<script lang="ts">
	import { onMount } from 'svelte';
	import Confirm from '$lib/components/ui/Confirm.svelte';
	import { store } from '$lib/store/db.svelte';
	import { acceptLink, inviteCoach, readLinks, removeLink, type Link } from '$lib/store/remote';

	/** The athlete invites a coach here; the coach accepts. Either side can end it. */
	let links = $state<Link[]>([]);
	let loaded = $state(false);
	let email = $state('');
	let failure = $state('');
	let message = $state('');
	let ending = $state<Link>();
	let confirming = $state(false);

	// A coach's accepted athletes are already listed as athletes, so only requests matter to them.
	const coach = $derived(store.account?.role === 'coach');

	// Nothing for a coach to act on once every request is accepted. With no links at all the
	// block stays, because it explains how an athlete connects.
	const settled = $derived(
		coach && !failure && (!loaded || (links.length > 0 && links.every((l) => l.accepted)))
	);

	async function attempt(work: () => Promise<unknown>) {
		failure = message = '';
		try {
			await work();
			links = await readLinks(store.account!);
			loaded = true;
		} catch {
			failure = 'That did not work. Check your connection and try again.';
		}
	}

	onMount(() => void attempt(async () => {}));

	function invite(event: SubmitEvent) {
		event.preventDefault();
		attempt(async () => {
			await inviteCoach(email);
			email = '';
			message = 'If that address belongs to a coach, your request is waiting for them.';
		});
	}

	const accept = (link: Link) =>
		attempt(async () => {
			await acceptLink(link);
			await store.loadRemote();
		});

	const end = () =>
		attempt(async () => {
			await removeLink(ending!);
			if (coach) await store.loadRemote();
		});
</script>

{#if !settled}
	<section class="panel grid w-full max-w-2xl gap-3 text-left" aria-labelledby="coach-links">
		<h2 id="coach-links">{coach ? 'Athlete requests' : 'Your coach'}</h2>
		<ul class="grid gap-2">
			{#each links as link (`${link.coachId}:${link.athleteId}`)}
				<li class="flex flex-wrap items-center justify-between gap-2">
					<span>
						{link.name}
						<span class="text-sm text-soft">{link.accepted ? 'connected' : 'waiting'}</span>
					</span>
					<span class="flex gap-2">
						{#if coach && !link.accepted}
							<button type="button" class="btn btn-primary" onclick={() => accept(link)}>
								Accept<span class="sr-only">&nbsp;{link.name}</span>
							</button>
						{/if}
						<button
							type="button"
							class="btn btn-ghost"
							onclick={() => ((ending = link), (confirming = true))}
						>
							Remove<span class="sr-only">&nbsp;{link.name}</span>
						</button>
					</span>
				</li>
			{:else}
				<li class="text-soft">{coach ? 'No requests yet.' : 'Not connected to a coach.'}</li>
			{/each}
		</ul>
		{#if !coach}
			<form class="flex flex-wrap items-end gap-2" onsubmit={invite}>
				<label class="field grow">
					Coach's email<input class="input" type="email" required bind:value={email} />
				</label>
				<button type="submit" class="btn">Send request</button>
			</form>
		{:else}
			<p class="text-sm text-soft">Athletes send a request to the email you sign in with.</p>
			<button type="button" class="btn justify-self-start" onclick={() => store.loadRemote()}>
				Refresh athletes
			</button>
		{/if}
		<p role="alert" class="text-sm text-error">{failure}</p>
		<p role="status" class="text-sm text-success">{message}</p>
	</section>
{/if}

<Confirm
	bind:open={confirming}
	title="Remove {ending?.name}?"
	body="The coach stops seeing this athlete's log and videos. Nothing logged is deleted."
	action="Remove"
	danger
	onconfirm={end}
/>
