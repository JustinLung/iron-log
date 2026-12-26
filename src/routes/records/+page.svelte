<script lang="ts">
	import { fromUnit } from '$lib/domain/units';
	import { shown, unit } from '$lib/units';
	import Plus from '@lucide/svelte/icons/plus';
	import Confirm from '$lib/components/Confirm.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Segmented from '$lib/components/Segmented.svelte';
	import {
		e1rm,
		e1rmSeries,
		loggedRecords,
		meetTotal,
		round1,
		scoredMeets,
		weeklyE1rm
	} from '$lib/domain/calc';
	import { formatFullDate, today } from '$lib/domain/date';
	import { COMPETITION_ID, recordSchema, type Lift } from '$lib/domain/types';
	import { linkErrors, parseForm } from '$lib/forms';
	import { swapIn } from '$lib/motion';
	import { store, uid } from '$lib/store/db.svelte';
	import { param, setParam } from '$lib/url';

	const TABS = [
		['squat', 'Squat'],
		['bench', 'Bench press'],
		['deadlift', 'Deadlift'],
		['total', 'Total']
	] as const;
	const KINDS = [
		['all', 'All'],
		['competition', 'Competition'],
		['gym', 'Gym'],
		['e1rm', 'Estimated 1RM'],
		['rep', 'Rep'],
		['volume', 'Volume']
	] as const;
	const KIND_LABEL = {
		competition: 'Competition PR',
		gym: 'Gym PR',
		e1rm: 'Estimated 1RM PR',
		rep: 'Rep PR',
		volume: 'Volume PR'
	};

	const tab = $derived(param('lift', TABS, 'squat'));
	const kind = $derived(param('kind', KINDS, 'all'));

	type Row = {
		id: string;
		kind: keyof typeof KIND_LABEL;
		weight: number;
		reps: number;
		date: string;
		variation: string;
		videoUrl: string;
		own: boolean;
	};

	/** Only the points where the running best went up. */
	const risers = <T,>(list: T[], value: (item: T) => number) => {
		let best = 0;
		return list.filter((item) => value(item) > best && (best = value(item)));
	};

	const rows = $derived.by((): Row[] => {
		const base = { reps: 1, videoUrl: '', own: false };
		if (tab === 'total') {
			const meets = scoredMeets(store.db.competitions);
			const comp = risers(meets, meetTotal).map((c): Row => ({
				...base,
				id: c.id,
				kind: 'competition',
				weight: meetTotal(c),
				date: c.date,
				variation: c.name
			}));
			const est = risers(
				weeklyE1rm(store.db.sessions).filter((w) => w.total),
				(w) => w.total!
			).map((w): Row => ({
				...base,
				id: `t-${w.week}`,
				kind: 'e1rm',
				weight: w.total!,
				date: w.week,
				variation: 'Sum of the three lifts, that week'
			}));
			return [...comp, ...est];
		}
		const lift = tab as Lift;
		const competition = store.exercise(COMPETITION_ID[lift])!.name;
		const stored = store.db.records
			.filter((r) => store.exercise(r.exerciseId)?.category === lift)
			.map((r): Row => ({ ...r, variation: store.exercise(r.exerciseId)!.name, own: true }));
		const est = risers(e1rmSeries(store.db.sessions, lift), (p) => p.value).map((p): Row => ({
			...base,
			id: `e-${p.date}`,
			kind: 'e1rm',
			weight: p.value,
			date: p.date,
			variation: competition
		}));
		// One typed in by hand stands for the same lift found in the log.
		const same = (r: { kind: string; date: string; weight: number; reps: number }) =>
			`${r.kind} ${r.date} ${shown(r.weight)} ${r.reps}`;
		const typed = new Set(stored.map(same));
		const found = loggedRecords(store.db.sessions, lift)
			.filter((record) => !typed.has(same(record)))
			.map((record): Row => ({
				...base,
				...record,
				variation: `${competition}, from the log`
			}));
		return [...stored, ...found, ...est];
	});

	const timeline = $derived(
		rows
			.filter((r) => kind === 'all' || r.kind === kind)
			.sort((a, b) => b.date.localeCompare(a.date))
	);
	const score = (r: Row) =>
		r.kind === 'volume' ? r.weight * r.reps : r.kind === 'rep' ? e1rm(r.weight, r.reps) : r.weight;
	const bests = $derived(
		KINDS.slice(1).flatMap(([key]) => {
			const best = rows.filter((r) => r.kind === key).sort((a, b) => score(b) - score(a))[0];
			return best ? [best] : [];
		})
	);
	const describe = (r: Row) =>
		r.reps > 1
			? `${shown(r.weight)} ${unit()} for ${r.reps}`
			: `${round1(shown(r.weight))} ${unit()}`;

	let adding = $state(false);
	let removing = $state<Row>();
	let confirming = $state(false);
	let errors = $state<Record<string, string>>({});

	function add(event: SubmitEvent) {
		const result = parseForm(event, recordSchema, (data) => ({
			...data,
			id: uid(),
			weight: fromUnit(Number(data.weight), unit()),
			reps: Number(data.reps)
		}));
		errors = result.errors;
		if (!result.data) return;
		store.db.records.push(result.data);
		adding = false;
	}
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl">Personal records</h1>
	{#if !store.isCoach}
		<button type="button" class="btn" onclick={() => ((errors = {}), (adding = true))}>
			<Plus size={16} />Add record
		</button>
	{/if}
</div>
<div class="flex flex-wrap justify-between gap-2">
	<Segmented label="Lift" value={tab} options={TABS} onchange={(v) => setParam('lift', v)} />
	<Segmented
		label="Record type"
		value={kind}
		options={KINDS}
		onchange={(v) => setParam('kind', v)}
	/>
</div>

{#if bests.length}
	<dl class="panel grid gap-4 sm:grid-cols-3 xl:grid-cols-5" {@attach swapIn(tab)}>
		{#each bests as best (best.kind)}
			<div>
				<dt class="text-[0.8125rem] text-soft">{KIND_LABEL[best.kind]}</dt>
				<dd class="figure">{describe(best)}</dd>
				<dd class="text-[0.8125rem] text-soft">
					{formatFullDate(best.date)}
				</dd>
			</div>
		{/each}
	</dl>
{/if}

<section class="panel" aria-labelledby="timeline" {@attach swapIn(`${tab}:${kind}`)}>
	<h2 id="timeline" class="mb-3">Timeline</h2>
	<ol class="divide-y divide-line">
		{#each timeline as record (record.id)}
			<li class="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
				<time datetime={record.date} class="text-sm text-soft">
					{formatFullDate(record.date)}
				</time>
				<div class="min-w-0">
					<p class="font-medium">{describe(record)}</p>
					<p class="text-[0.8125rem] text-soft">{KIND_LABEL[record.kind]}, {record.variation}</p>
				</div>
				<div class="flex gap-2">
					{#if record.videoUrl}<a
							class="btn"
							href={record.videoUrl}
							target="_blank"
							rel="noreferrer"
						>
							Watch video
						</a>{/if}
					{#if record.own && !store.isCoach}
						<button
							type="button"
							class="btn btn-ghost hover:text-error focus-visible:text-error"
							onclick={() => ((removing = record), (confirming = true))}
						>
							Delete
						</button>
					{/if}
				</div>
			</li>
		{:else}
			<li><Empty title="No records of this type yet." /></li>
		{/each}
	</ol>
</section>

<Confirm
	bind:open={confirming}
	title="Delete this record?"
	body={removing
		? `${describe(removing)}, ${formatFullDate(removing.date)}. This cannot be undone.`
		: ''}
	action="Delete record"
	danger
	onconfirm={() => (store.db.records = store.db.records.filter((r) => r.id !== removing?.id))}
/>

<Modal bind:open={adding} title="Add record">
	<form class="grid gap-3" onsubmit={add} {@attach linkErrors(errors)} novalidate>
		<label class="field">
			Exercise
			<select class="input" name="exerciseId">
				{#each store.exercises.filter((e) => e.category !== 'accessory') as e (e.id)}<option
						value={e.id}
					>
						{e.name}
					</option>{/each}
			</select>
		</label>
		<label class="field">
			Record type
			<select class="input" name="kind">
				<option value="gym">Gym PR</option><option value="competition">
					Competition PR
				</option><option value="rep">Rep PR</option><option value="volume">Volume PR</option>
			</select>
		</label>
		<div class="grid grid-cols-3 gap-3">
			<label class="field">
				Weight, {unit()}<input
					class="input"
					name="weight"
					type="number"
					step="0.5"
					aria-invalid={!!errors.weight}
				/><span class="text-error">{errors.weight}</span>
			</label>
			<label class="field">
				Reps<input
					class="input"
					name="reps"
					type="number"
					value="1"
					aria-invalid={!!errors.reps}
				/><span class="text-error">{errors.reps}</span>
			</label>
			<label class="field">
				Date<input class="input" name="date" type="date" value={today()} max={today()} /><span
					class="text-error"
				>
					{errors.date}
				</span>
			</label>
		</div>
		<label class="field">
			Video link, optional<input
				class="input"
				name="videoUrl"
				type="url"
				aria-invalid={!!errors.videoUrl}
			/><span class="text-error">{errors.videoUrl}</span>
		</label>
		<button type="submit" class="btn btn-primary justify-self-end">Save record</button>
	</form>
</Modal>
