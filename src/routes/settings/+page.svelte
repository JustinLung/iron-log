<script lang="ts">
	import Confirm from '$lib/components/Confirm.svelte';
	import { sessionsCsv } from '$lib/domain/csv';
	import { today } from '$lib/domain/date';
	import { dbSchema, type Db } from '$lib/domain/types';
	import { logVideoIds } from '$lib/domain/video';
	import { store } from '$lib/store/db.svelte';
	import { deleteVideos } from '$lib/store/videos';

	let resetting = $state(false);
	let message = $state('');
	let failed = $state(false);

	function download(content: string, type: string, extension: string) {
		const url = URL.createObjectURL(new Blob([content], { type }));
		const link = Object.assign(document.createElement('a'), {
			href: url,
			download: `ironlog-${today()}.${extension}`
		});
		link.click();
		URL.revokeObjectURL(url);
	}

	function exportCsv() {
		const csv = sessionsCsv(
			store.db.sessions,
			(id) => store.exercise(id)?.name ?? 'Unknown exercise'
		);
		// The byte order mark makes Excel read the file as UTF-8.
		download(`\uFEFF${csv}`, 'text/csv;charset=utf-8', 'csv');
	}

	function exportData() {
		download(JSON.stringify(store.db), 'application/json', 'json');
	}

	let pending: Db | undefined;
	let importing = $state(false);

	function replaceLog() {
		if (!pending) return;
		const kept = new Set(logVideoIds(pending));
		deleteVideos(
			store.workspace.activeId,
			logVideoIds(store.db).filter((id) => !kept.has(id))
		).catch(() => {});
		store.db = pending;
		failed = false;
		message = 'Training log imported.';
	}

	async function importData(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		try {
			// Checked first, so the question is only asked about a file that can be imported.
			pending = dbSchema.parse(JSON.parse(await file.text()));
			message = '';
			importing = true;
		} catch {
			failed = true;
			message = 'That file is not an IRONLOG export. Nothing was changed.';
		}
	}
</script>

<h1 class="text-2xl">Settings</h1>

<!-- These belong to the athlete; signed in, a coach cannot save them. -->
{#if !(store.remote && store.isCoach)}
	<section class="panel grid max-w-2xl gap-4" aria-labelledby="training">
		<h2 id="training">Training</h2>
		<label class="field max-w-xs">
			Round percentage weights to
			<select
				class="input"
				value={store.db.settings.roundTo}
				onchange={(e) => (store.db.settings.roundTo = Number(e.currentTarget.value))}
			>
				<option value={0.5}>0.5 kg</option><option value={1}>1 kg</option><option value={2.5}>
					2.5 kg
				</option><option value={5}>5 kg</option>
			</select>
		</label>
		<label class="flex min-h-10 items-center gap-2 text-sm">
			<input
				type="checkbox"
				class="size-4 accent-accent"
				bind:checked={store.db.settings.restTimerSound}
			/>
			Play a sound when rest is over
		</label>
	</section>
{/if}

<section class="panel grid max-w-2xl gap-3" aria-labelledby="data">
	<h2 id="data">Your data</h2>
	<p class="text-soft">
		{store.remote ? 'Logs are saved to your account.' : 'Logs are stored in this browser only.'}
		CSV lists {store.db.athlete.name}'s logged sets for a spreadsheet. JSON is a full copy of their
		log, including programs and competitions. Neither includes videos.
	</p>
	<div class="flex flex-wrap gap-2">
		<button type="button" class="btn" onclick={exportCsv}>Export CSV</button>
		<button type="button" class="btn" onclick={exportData}>Export JSON</button>
		{#if store.isCoach && !store.remote}
			<label class="btn has-focus-visible:outline-2 has-focus-visible:outline-accent">
				Import log
				<input
					type="file"
					accept="application/json"
					class="sr-only"
					onchange={(e) => importData(e.currentTarget)}
				/>
			</label>
			<button type="button" class="btn btn-danger" onclick={() => (resetting = true)}>
				Restore sample data
			</button>
		{/if}
		{#if store.remote}
			<button type="button" class="btn" onclick={() => store.signOut()}>Sign out</button>
		{/if}
	</div>
	<p role="status" class="text-sm {failed ? 'text-error' : 'text-success'}">{message}</p>
</section>

<Confirm
	bind:open={resetting}
	title="Restore the sample data?"
	body="Every athlete and video in this browser is removed and the sample athletes come back. This cannot be undone."
	action="Replace all athletes"
	danger
	onconfirm={() => store.reset()}
/>
<Confirm
	bind:open={importing}
	title="Replace {store.db.athlete.name}'s log with this file?"
	body="Their program, log and any videos the file does not list are removed. Export does not include videos."
	action="Replace log"
	danger
	onconfirm={replaceLog}
/>
