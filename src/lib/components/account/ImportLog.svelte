<script lang="ts">
	import { onMount } from 'svelte';
	import {
		addTo,
		additions,
		describeAdditions,
		missingComments,
		readLogs
	} from '#lib/domain/transfer/import.ts';
	import { missingVideos } from '#lib/domain/video/uploads.ts';
	import type { Db } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { localVideo } from '#lib/store/video/videos.ts';

	/** Signed in: brings in a log from the app's local mode, by file or from this browser. */
	let logs = $state.raw<Db[]>([]);
	let chosen = $state(0);
	let local = $state(false);
	let message = $state('');
	let failed = $state(false);

	const role = $derived(store.isCoach ? 'coach' : 'athlete');
	const found = $derived(logs[chosen] ? additions(logs[chosen], store.db, role) : undefined);
	const what = $derived(found ? describeAdditions(found) : '');
	let busy = $state(false);

	// Counted against the log as it will be, so that videos of what is about to be added count too.
	const videos = $derived.by(() => {
		if (!found) return [];
		const after = $state.snapshot(store.db);
		addTo(after, $state.snapshot(found));
		return missingVideos(logs[chosen], after, role);
	});
	/** Those whose file is in this browser. A log exported elsewhere brings none. */
	let files = $state.raw<{ target: (typeof videos)[number]; file: Blob }[]>([]);
	$effect(() => {
		const list = videos;
		let stale = false;
		Promise.all(
			list.map(async (target) => {
				const file = await localVideo(target.video.id).catch(() => undefined);
				return file ? [{ target, file }] : [];
			})
		).then((found) => {
			if (!stale) files = found.flat();
		});
		return () => (stale = true);
	});
	const filmed = $derived(
		files.length ? `${files.length} ${files.length === 1 ? 'video' : 'videos'}` : ''
	);
	const offered = $derived([what, filmed].filter(Boolean).join(' and '));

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

	async function add() {
		if (!found) return;
		const athleteId = store.workspace.activeId;
		const added = what;
		const uploads = files;
		const count = filmed;
		const comments = missingComments(
			logs[chosen],
			store.db,
			role,
			uploads.map((u) => u.target.video.id)
		);
		busy = true;
		failed = false;
		message = '';
		try {
			addTo(store.db, $state.snapshot(found));
			logs = [];
			await store.save();
			const saved = store.unsentCount
				? `Added ${added || 'them'} on this device. Not all of it is saved to your account yet; it will be tried again.`
				: added
					? `Saved ${added}.`
					: '';
			for (const { target, file } of uploads) {
				const { name, id } = target.video;
				await store.addVideo(athleteId, target.target, file, { name, id });
			}
			// After the videos are queued, so that a failure leaves no thread without its video.
			const log = store.workspace.athletes.find((a) => a.id === athleteId)?.log;
			log?.comments.push(...comments);
			message = [saved, count ? `${count} queued to upload.` : ''].filter(Boolean).join(' ');
			failed = !!store.unsentCount;
		} catch {
			failed = true;
			message = 'Not every video could be read or queued. Import the same log again to retry.';
		} finally {
			busy = false;
		}
	}
</script>

<section class="panel grid max-w-2xl gap-3" aria-labelledby="import">
	<h2 id="import">Import a local log</h2>
	<p class="text-soft">
		{store.isCoach
			? `Adds training blocks and custom exercises to ${store.db.athlete.name}.`
			: 'Adds your workouts, records, meets and custom exercises. Your coach imports training blocks.'}
		Nothing already in the account is replaced. Videos come along when their files are in this browser.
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
		{#if offered}
			<p>Found {offered} to add to {store.db.athlete.name}.</p>
			<button type="button" class="btn btn-primary justify-self-start" onclick={add}>
				Add them
			</button>
		{:else}
			<p>There is nothing in it that this account lacks.</p>
		{/if}
	{/if}
	{#if busy}
		<p role="status" class="text-sm text-soft">
			{store.saving ? `Saving ${store.saving.done} of ${store.saving.total}` : 'Saving'}
		</p>
	{/if}
	<p role="status" class="text-sm {failed ? 'text-warning' : 'text-success'}">{message}</p>
</section>
