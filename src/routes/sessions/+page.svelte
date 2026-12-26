<script lang="ts">
	import { page } from '$app/state';
	import Empty from '$lib/components/Empty.svelte';
	import UpcomingList from '$lib/components/UpcomingList.svelte';
	import { sessionVolume } from '$lib/domain/calc';
	import { formatFullDate } from '$lib/domain/date';
	import { sessionVideoIds } from '$lib/domain/video';
	import { store } from '$lib/store/db.svelte';
	import { setParam } from '$lib/url';

	const SIZE = 15;
	const all = $derived([...store.db.sessions].sort((a, b) => b.date.localeCompare(a.date)));
	const pages = $derived(Math.max(1, Math.ceil(all.length / SIZE)));
	const current = $derived(
		Math.min(pages, Math.max(1, Number(page.url.searchParams.get('page')) || 1))
	);
</script>

<h1 class="text-2xl">Workout sessions</h1>

<section class="panel" aria-labelledby="next">
	<h2 id="next" class="mb-2">Up next</h2>
	<UpcomingList plans={store.upcoming(3)}>
		{#snippet detail(plan)}{plan.week}{/snippet}
	</UpcomingList>
</section>

<section class="panel overflow-x-auto" aria-labelledby="log">
	<h2 id="log" class="mb-3">Log</h2>
	{#if all.length}
		<table class="table min-w-[36rem]">
			<thead>
				<tr><th>Date</th><th>Session</th><th>Status</th><th>Volume</th><th>Duration</th></tr>
			</thead>
			<tbody>
				{#each all.slice((current - 1) * SIZE, current * SIZE) as session (session.id)}
					{const videos = $derived(sessionVideoIds(session).length)}
					<tr>
						<td class="text-soft">
							{formatFullDate(session.date)}
						</td>
						<td>
							<a href="/sessions/{session.id}" class="hover:text-accent">{session.name}</a>
							<span class="block text-[0.8125rem] text-soft">
								{session.week}{videos ? `, ${videos} ${videos === 1 ? 'video' : 'videos'}` : ''}
							</span>
						</td>
						<td class={session.status === 'in_progress' ? 'text-accent' : 'text-soft'}>
							{session.status === 'in_progress'
								? 'In progress'
								: session.status === 'skipped'
									? 'Skipped'
									: 'Completed'}
						</td>
						<td>{Math.round(sessionVolume(session)).toLocaleString()} kg</td>
						<td>{session.durationMin} min</td>
					</tr>
				{/each}
			</tbody>
		</table>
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
