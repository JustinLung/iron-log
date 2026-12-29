<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import { bySet } from '#lib/domain/training/records.ts';
	import { fromUnit, unitMessage } from '#lib/domain/units.ts';
	import { shown, unit } from '#lib/utils/units.ts';
	import Plus from '@lucide/svelte/icons/plus';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import VideoButton from '#lib/components/video/VideoButton.svelte';
	import {
		e1rm,
		e1rmSets,
		loggedRecords,
		meetTotal,
		round1,
		scoredMeets,
		weeklyE1rm
	} from '#lib/domain/training/calc.ts';
	import { formatFullDate, today } from '#lib/domain/date.ts';
	import { COMPETITION_ID, recordSchema, type Lift } from '#lib/domain/types.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { swapIn } from '#lib/utils/motion.ts';
	import { store, uid } from '#lib/store/db.svelte.ts';
	import { param, setParam } from '#lib/utils/url.ts';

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
		exerciseId?: string;
		/** The estimate read from the set, on a line that also shows the set itself. */
		estimate?: number;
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
		const est = risers(e1rmSets(store.db.sessions, lift), (p) => p.value).map((p): Row => ({
			...base,
			id: `e-${p.date}`,
			kind: 'e1rm',
			weight: p.weight,
			reps: p.reps,
			estimate: p.value,
			date: p.date,
			exerciseId: COMPETITION_ID[lift],
			variation: `${competition}, from the log`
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
				exerciseId: COMPETITION_ID[lift],
				variation: `${competition}, from the log`
			}));
		return [...stored, ...found, ...est];
	});

	// A set is listed when any of its records is of the chosen type, with all of them named.
	const timeline = $derived(
		bySet(rows, shown)
			.filter((line) => kind === 'all' || line.records.some((r) => r.kind === kind))
			.sort((a, b) => b.records[0].date.localeCompare(a.records[0].date))
	);
	// On a phone the timeline grows on request. Another lift or record type starts over.
	const phone = new MediaQuery('width < 40rem');
	const PAGE = 10;
	let limit = $derived((void tab, void kind, PAGE));
	const listed = $derived(phone.current ? timeline.slice(0, limit) : timeline);
	const score = (r: Row) =>
		r.kind === 'volume'
			? r.weight * r.reps
			: r.kind === 'rep'
				? e1rm(r.weight, r.reps)
				: (r.estimate ?? r.weight);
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
	const figure = (r: Row) =>
		r.estimate === undefined ? describe(r) : `${round1(shown(r.estimate))} ${unit()}`;
	const labels = (records: Row[]) =>
		records
			.map((r) =>
				r.estimate === undefined ? KIND_LABEL[r.kind] : `${KIND_LABEL[r.kind]} of ${figure(r)}`
			)
			.filter((label, i, all) => all.indexOf(label) === i)
			.join(', ');

	let adding = $state(false);
	let removing = $state<Row[]>([]);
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

<BackLink />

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
	<dl
		class="panel grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]"
		{@attach swapIn(tab)}
	>
		{#each bests as best (best.kind)}
			<div>
				<dt class="text-[0.8125rem] text-soft">{KIND_LABEL[best.kind]}</dt>
				<dd class="figure max-sm:text-2xl">{figure(best)}</dd>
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
		{#each listed as line (line.key)}
			{const first = $derived(line.records[0])}
			{const own = $derived(line.records.filter((r) => r.own))}
			{const link = $derived(line.records.find((r) => r.videoUrl)?.videoUrl)}
			{const stored = $derived(
				own.flatMap((r) => store.db.records.find((s) => s.id === r.id) ?? [])
			)}
			{const filmed = $derived(stored.filter((r) => r.video))}
			<li class="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
				<time datetime={first.date} class="text-sm text-soft">
					{formatFullDate(first.date)}
				</time>
				<div class="min-w-0">
					<p class="font-medium">{describe(first)}</p>
					<p class="text-[0.8125rem] text-soft">{labels(line.records)}</p>
					<p class="text-[0.8125rem] text-soft">{(own[0] ?? first).variation}</p>
				</div>
				<div class="flex gap-2">
					{#each filmed.length ? filmed : stored.slice(0, 1) as record (record.id)}
						<VideoButton
							holder={record}
							target={{ kind: 'record', recordId: record.id }}
							label="{describe(first)}, {formatFullDate(first.date)}"
						/>
					{/each}
					{#if link}<a class="btn" href={link} target="_blank" rel="noreferrer">Watch video</a>{/if}
					{#if own.length && !store.isCoach}
						<button
							type="button"
							class="btn hover:text-error focus-visible:text-error"
							onclick={() => ((removing = own), (confirming = true))}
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
	{#if timeline.length > listed.length}
		<button type="button" class="btn mt-3" onclick={() => (limit += PAGE)}>
			Show more, {timeline.length - listed.length} left
		</button>
	{/if}
</section>

<Confirm
	bind:open={confirming}
	title="Delete this record?"
	body={removing.length
		? `${labels(removing)}: ${describe(removing[0])}, ${formatFullDate(removing[0].date)}. This cannot be undone.`
		: ''}
	action="Delete record"
	danger
	onconfirm={() => {
		const gone = new Set(removing.map((r) => r.id));
		const videos = store.db.records.flatMap((r) => (gone.has(r.id) && r.video ? [r.video.id] : []));
		void store.removeVideos(store.workspace.activeId, videos);
		void store.uploads.discardWhere((t) => t.kind === 'record' && gone.has(t.recordId));
		store.db.records = store.db.records.filter((r) => !gone.has(r.id));
	}}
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
				/><span class="text-error">{unitMessage(errors.weight, unit())}</span>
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
