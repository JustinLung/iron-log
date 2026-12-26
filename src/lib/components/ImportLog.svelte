<script lang="ts">
	import { onMount } from 'svelte';
	import { addTo, additions, describeAdditions, readLogs } from '$lib/domain/import';
	import type { Db } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';

	/** Signed in: brings in a log from the app's local mode, by file or from this browser. */
	let logs = $state.raw<Db[]>([]);
	let chosen = $state(0);
	let local = $state(false);
	let message = $state('');
	let failed = $state(false);

	const role = $derived(store.isCoach ? 'coach' : 'athlete');
	const found = $derived(logs[chosen] ? additions(logs[chosen], store.db, role) : undefined);
	const what = $derived(found ? describeAdditions(found) : '');

	onMount(() => {
		local = !!store.localLog();
	});

	function load(raw: string) {
		message = '';
		failed = false;
		chosen = 0;
		try {
			logs = readLogs(raw);
		} catch {
			logs = [];
			failed = true;
			message = 'That is not an IRONLOG log. Nothing was changed.';
		}
	}

	async function fromFile(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (file) load(await file.text());
	}

	function add() {
		if (!found) return;
		addTo(store.db, $state.snapshot(found));
		message = `Added ${what}.`;
		logs = [];
	}
</script>

<section class="panel grid max-w-2xl gap-3" aria-labelledby="import">
	<h2 id="import">Import a local log</h2>
	<p class="text-soft">
		{store.isCoach
			? `Adds programs and custom exercises to ${store.db.athlete.name}.`
			: 'Adds your workouts, records, meets and custom exercises. Your coach imports programs.'}
		Nothing already in the account is replaced, and videos are not included.
	</p>
	<div class="flex flex-wrap gap-2">
		<label class="btn has-focus-visible:outline-2 has-focus-visible:outline-accent">
			Choose a file
			<input
				type="file"
				accept="application/json"
				class="sr-only"
				onchange={(e) => fromFile(e.currentTarget)}
			/>
		</label>
		{#if local}
			<button type="button" class="btn" onclick={() => load(store.localLog() ?? '')}>
				Use the log in this browser
			</button>
		{/if}
	</div>
	{#if logs.length > 1}
		<label class="field max-w-xs">
			Whose log
			<select class="input" bind:value={chosen}>
				{#each logs as log, i (i)}<option value={i}>{log.athlete.name}</option>{/each}
			</select>
		</label>
	{/if}
	{#if found}
		{#if what}
			<p>Found {what} to add to {store.db.athlete.name}.</p>
			<button type="button" class="btn btn-primary justify-self-start" onclick={add}>
				Add them
			</button>
		{:else}
			<p>There is nothing in it that this account lacks.</p>
		{/if}
	{/if}
	<p role="status" class="text-sm {failed ? 'text-error' : 'text-success'}">{message}</p>
</section>
