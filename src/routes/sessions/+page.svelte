<script lang="ts">
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import { volume } from '#lib/utils/units.ts';
	import { page } from '$app/state';
	import Empty from '#lib/components/ui/Empty.svelte';
	import UpcomingList from '#lib/components/workout/UpcomingList.svelte';
	import { sessionVolume } from '#lib/domain/training/calc.ts';
	import { formatFullDate } from '#lib/domain/date.ts';
	import { videoSuffix } from '#lib/domain/video/video.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { setParam } from '#lib/utils/url.ts';

	const SIZE = 15;
	const all = $derived([...store.db.sessions].sort((a, b) => b.date.localeCompare(a.date)));
	const pages = $derived(Math.max(1, Math.ceil(all.length / SIZE)));
	const current = $derived(
		Math.min(pages, Math.max(1, Number(page.url.searchParams.get('page')) || 1))
	);
	const shown = $derived(all.slice((current - 1) * SIZE, current * SIZE));
	const STATUS = { in_progress: 'In progress', skipped: 'Skipped', completed: 'Completed' };
	const tone = (status: keyof typeof STATUS) =>
		status === 'in_progress' ? 'text-accent' : 'text-soft';
</script>

<BackLink />

<h1 class="text-2xl">Workout sessions</h1>

<section class="panel" aria-labelledby="next">
	<h2 id="next" class="mb-2">Up next</h2>
	<UpcomingList plans={store.upcoming(3)}>
		{#snippet detail(plan)}{plan.week}{/snippet}
	</UpcomingList>
</section>

<section class="panel @container" aria-labelledby="log">
	<h2 id="log" class="mb-3">Log</h2>
	{#if all.length}
		<!-- A panel too narrow for the table stacks each session instead. -->
		<ul class="divide-y divide-line text-sm @xl:hidden">
			{#each shown as session (session.id)}
				<li class="py-3">
					<div class="flex items-start justify-between gap-3">
						<a
							href="/sessions/{session.id}"
							class="inline-flex min-h-8 min-w-0 items-center wrap-break-word hover:text-accent"
						>
							{session.name}
						</a>
						<span class="shrink-0 {tone(session.status)}">{STATUS[session.status]}</span>
					</div>
					<p class="text-[0.8125rem] text-soft">{session.week}{videoSuffix(session)}</p>
					<p class="mt-1 flex flex-wrap gap-x-3 text-[0.8125rem]">
						<span class="text-soft">{formatFullDate(session.date)}</span>
						<span>{volume(sessionVolume(session))}</span>
						<span>{session.durationMin} min</span>
					</p>
				</li>
			{/each}
		</ul>
		<!-- `.table` is also a display utility that beats `hidden`, hence the wrapper. -->
		<div class="hidden @xl:block">
			<table class="table">
				<thead>
					<tr><th>Date</th><th>Session</th><th>Status</th><th>Volume</th><th>Duration</th></tr>
				</thead>
				<tbody>
					{#each shown as session (session.id)}
						<tr>
							<td class="text-soft">
								{formatFullDate(session.date)}
							</td>
							<td>
								<a
									href="/sessions/{session.id}"
									class="inline-flex min-h-8 items-center hover:text-accent"
								>
									{session.name}
								</a>
								<span class="block text-[0.8125rem] text-soft">
									{session.week}{videoSuffix(session)}
								</span>
							</td>
							<td class={tone(session.status)}>{STATUS[session.status]}</td>
							<td>{volume(sessionVolume(session))}</td>
							<td>{session.durationMin} min</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="mt-3 flex items-center justify-end gap-3 text-sm">
			<button
				type="button"
				class="btn"
				disabled={current === 1}
				onclick={() => setParam('page', String(current - 1))}
			>
				Newer
			</button>
			<span class="text-soft">{current} of {pages}</span>
			<button
				type="button"
				class="btn"
				disabled={current === pages}
				onclick={() => setParam('page', String(current + 1))}
			>
				Older
			</button>
		</div>
	{:else}
		<Empty title="Your logged workouts appear here." />
	{/if}
</section>
