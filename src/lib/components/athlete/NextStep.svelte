<script lang="ts">
	import { store } from '#lib/store/db.svelte.ts';

	/** For an athlete with nothing to train: whether they have a coach, and what to do about it. */
</script>

<p class="text-sm text-soft">
	{#if store.connected === false}
		You are not connected to a coach. Open the invite link your coach sends you.
	{:else if store.connected}
		You are connected to your coach. Your training shows up here once they plan it.
	{:else}
		Your training shows up here once your coach plans it.
	{/if}
</p>
