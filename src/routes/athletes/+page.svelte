<script lang="ts">
	import { untrack } from 'svelte';
	import type { Unit } from '$lib/domain/types';
	import { fromUnit, unitMessage } from '$lib/domain/units';
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import CoachLinks from '$lib/components/account/CoachLinks.svelte';
	import Confirm from '$lib/components/ui/Confirm.svelte';
	import Modal from '$lib/components/ui/Modal.svelte';
	import CategoryFields from '$lib/components/athlete/CategoryFields.svelte';
	import { completedSessions, consistency } from '$lib/domain/training/calc';
	import { addDays, formatDate, today } from '$lib/domain/date';
	import { athleteSchema } from '$lib/domain/types';
	import { linkErrors, parseForm } from '$lib/utils/forms';
	import { store } from '$lib/store/db.svelte';
	import { countWaiting, removeLink } from '$lib/store/supabase/remote';

	const rows = $derived(
		store.workspace.athletes.map(({ id, log }) => ({
			id,
			athlete: log.athlete,
			velocity: log.velocityTracking,
			program: log.programs.find((p) => !p.archived)?.name,
			last: completedSessions(log.sessions).at(-1)?.date,
			recent: consistency(log, addDays(today(), -28), today())
		}))
	);

	/** A list this long is quicker to search than to scroll. */
	const SEARCHABLE = 6;
	let search = $state('');
	// Without the box there would be no way to clear what was typed in it.
	const query = $derived(rows.length >= SEARCHABLE ? search.trim().toLowerCase() : '');
	const found = $derived(rows.filter((r) => r.athlete.name.toLowerCase().includes(query)));

	let inviting = $state(false);
	/** Requests from before invite links, which are answered in the invite dialog. */
	let waiting = $state(0);
	const count = $derived(rows.length);
	$effect(() => {
		// Read again when an athlete comes or goes, and after the dialog has been used.
		void count;
		if (!store.remote || inviting) return;
		countWaiting(untrack(() => store.account!)).then(
			(n) => (waiting = n),
			// The dialog says what went wrong when it is opened.
			() => {}
		);
	});

	let adding = $state(false);
	let errors = $state<Record<string, string>>({});
	let unit = $state<Unit>('kg');

	function add(event: SubmitEvent) {
		const result = parseForm(event, athleteSchema, (data) => ({
			name: data.name,
			sex: data.sex,
			weightClass: data.weightClass,
			bodyweight: fromUnit(Number(data.bodyweight), unit),
			trainingMax: {
				squat: fromUnit(Number(data.squat), unit),
				bench: fromUnit(Number(data.bench), unit),
				deadlift: fromUnit(Number(data.deadlift), unit)
			}
		}));
		errors = result.errors;
		if (!result.data) return;
		adding = false;
		store.addAthlete(result.data, unit);
		goto('/programs');
	}

	function open(id: string, href: string) {
		store.select(id);
		goto(href);
	}

	let ending = $state<{ id: string; name: string }>();
	let confirming = $state(false);
	let failure = $state('');

	async function remove() {
		failure = '';
		// Changes still waiting to be sent could never be sent once the link is gone.
		if (store.unsaved) {
			failure = 'Some changes are not saved yet. Try again once they are.';
			return;
		}
		try {
			await removeLink({ coachId: store.account!.id, athleteId: ending!.id });
			await store.loadRemote();
		} catch {
			failure = 'That did not work. Check your connection and try again.';
		}
	}

	const MAXES = [
		['squat', 'Squat'],
		['bench', 'Bench'],
		['deadlift', 'Deadlift']
	] as const;
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Athletes</h1>
	{#if store.remote}
		<button type="button" class="btn btn-primary" onclick={() => (inviting = true)}>
			<Plus size={16} />Invite athletes{waiting ? ` (${waiting} waiting)` : ''}
		</button>
	{:else}
		<button type="button" class="btn" onclick={() => ((errors = {}), (adding = true))}>
			<Plus size={16} />Add athlete
		</button>
	{/if}
</div>

{#if rows.length >= SEARCHABLE}
	<input
		class="input max-w-sm"
		type="search"
		placeholder="Search by name"
		aria-label="Search athletes"
		bind:value={search}
	/>
{/if}

<ul class="panel grid divide-y divide-line" aria-label="Athletes">
	{#each found as row (row.id)}
		<li class="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
			<div class="min-w-0 grow basis-72">
				<h2>{row.athlete.name}</h2>
				<p class="text-[0.8125rem] text-soft">
					{row.athlete.weightClass}, {row.program ?? 'no program yet'}
				</p>
				<p class="text-[0.8125rem] text-soft">
					Last workout {row.last ? formatDate(row.last) : 'never'}. Last 4 weeks:
					{row.recent.done} done, {row.recent.missed} missed
				</p>
			</div>
			<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
				<input
					type="checkbox"
					class="size-4 accent-accent"
					checked={row.velocity}
					onchange={(e) => store.setVelocityTracking(row.id, e.currentTarget.checked)}
				/>
				Velocity tracking<span class="sr-only">&nbsp;for {row.athlete.name}</span>
			</label>
			<div class="flex flex-wrap gap-2">
				<button type="button" class="btn" onclick={() => open(row.id, '/')}>
					Progress<span class="sr-only">&nbsp;of {row.athlete.name}</span>
				</button>
				<button type="button" class="btn" onclick={() => open(row.id, '/programs')}>
					Programs<span class="sr-only">&nbsp;of {row.athlete.name}</span>
				</button>
				{#if store.remote}
					<button
						type="button"
						class="btn btn-danger"
						onclick={() => ((ending = { id: row.id, name: row.athlete.name }), (confirming = true))}
					>
						Remove<span class="sr-only">&nbsp;{row.athlete.name}</span>
					</button>
				{/if}
			</div>
		</li>
	{:else}
		<li class="text-soft">No athlete matches “{search}”.</li>
	{/each}
</ul>

<p role="alert" class="text-sm text-error">{failure}</p>

<Modal bind:open={inviting} title="Invite athletes">
	<CoachLinks bare />
</Modal>

<Confirm
	bind:open={confirming}
	title="Remove {ending?.name}?"
	body="You stop seeing this athlete's log and videos. Nothing logged is deleted. They can connect again with your invite link; make a new link to prevent that."
	action="Remove"
	danger
	onconfirm={remove}
/>

<Modal bind:open={adding} title="Add athlete">
	<form class="grid gap-3 sm:grid-cols-2" onsubmit={add} {@attach linkErrors(errors)} novalidate>
		<label class="field">
			Name<input class="input" name="name" aria-invalid={!!errors.name} /><span class="text-error">
				{errors.name}
			</span>
		</label>
		<CategoryFields error={errors.weightClass} />
		<label class="field">
			Weights in<select class="input" bind:value={unit}>
				<option value="kg">Kilograms</option><option value="lb">Pounds</option>
			</select>
		</label>
		<label class="field">
			Bodyweight, {unit}<input class="input" type="number" step="0.05" name="bodyweight" /><span
				class="text-error"
			>
				{unitMessage(errors.bodyweight, unit)}
			</span>
		</label>
		<fieldset class="grid grid-cols-3 gap-3 sm:col-span-2">
			<legend class="mb-2 text-sm">Training max, {unit}</legend>
			{#each MAXES as [key, label] (key)}
				<label class="field">
					{label}<input class="input" type="number" step="0.5" name={key} value="0" /><span
						class="text-error"
					>
						{unitMessage(errors[`trainingMax.${key}`], unit)}
					</span>
				</label>
			{/each}
		</fieldset>
		<button type="submit" class="btn btn-primary sm:col-span-2 sm:justify-self-end">
			Add athlete
		</button>
	</form>
</Modal>
