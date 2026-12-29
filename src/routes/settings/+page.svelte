<script lang="ts">
	import { DEFAULT_STEP } from '#lib/domain/units.ts';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import DeleteAccount from '#lib/components/account/DeleteAccount.svelte';
	import ImportLog from '#lib/components/account/ImportLog.svelte';
	import LoginSettings from '#lib/components/account/LoginSettings.svelte';
	import { sessionsCsv } from '#lib/domain/transfer/csv.ts';
	import { today } from '#lib/domain/date.ts';
	import { dbSchema, type Db, type Unit } from '#lib/domain/types.ts';
	import { logVideoIds } from '#lib/domain/video/video.ts';
	import { store } from '#lib/store/db.svelte.ts';

	const STEPS: Record<Unit, number[]> = { kg: [0.5, 1, 2.5, 5], lb: [1, 2.5, 5] };

	// The step means a different weight in the other unit, so it starts over.
	const setUnit = (unit: Unit) =>
		(store.db.settings = { ...store.db.settings, unit, roundTo: DEFAULT_STEP[unit] });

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
			(id) => store.exercise(id)?.name ?? 'Unknown exercise',
			store.db.settings.unit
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
		void store.removeVideos(
			store.workspace.activeId,
			logVideoIds(store.db).filter((id) => !kept.has(id))
		);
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
		<div class="flex flex-wrap gap-3">
			<label class="field w-40">
				Weights in
				<select
					class="input"
					value={store.db.settings.unit}
					onchange={(e) => setUnit(e.currentTarget.value as Unit)}
				>
					<option value="kg">Kilograms</option><option value="lb">Pounds</option>
				</select>
			</label>
			<label class="field max-w-xs">
				Round percentage weights to
				<select
					class="input"
					value={store.db.settings.roundTo}
					onchange={(e) => (store.db.settings.roundTo = Number(e.currentTarget.value))}
				>
					{#each STEPS[store.db.settings.unit] as step (step)}
						<option value={step}>{step} {store.db.settings.unit}</option>
					{/each}
				</select>
			</label>
		</div>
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
		log, including training blocks and competitions, always in kg. Neither includes videos.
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

{#if store.remote}
	<ImportLog />
	<LoginSettings />
	<DeleteAccount />
{/if}

<p class="text-sm"><a href="/privacy" class="text-soft underline">Privacy notice</a></p>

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
	body="Their training blocks, log and any videos the file does not list are removed. Export does not include videos."
	action="Replace log"
	danger
	onconfirm={replaceLog}
/>
