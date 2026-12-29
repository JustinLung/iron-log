<script lang="ts">
	import { shown, unit } from '#lib/utils/units.ts';
	import History from '@lucide/svelte/icons/history';
	import { formatDate } from '#lib/domain/date.ts';
	import { lastTime, sameProtocol } from '#lib/domain/training/log.ts';
	import type { LoggedSet } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	type Props = { exerciseId: string; dayId: string; date: string; planned: LoggedSet[] };
	let { exerciseId, dayId, date, planned }: Props = $props();

	const previous = $derived(lastTime(store.db.sessions, exerciseId, date, dayId));
</script>

{#if previous}
	<details class="text-sm">
		<summary class="flex min-h-8 cursor-pointer flex-wrap items-center gap-2">
			<History size={16} class="text-warning" aria-hidden="true" />
			<span class="font-medium">Last time</span>
			{#if sameProtocol(previous.exercise.sets, planned)}
				<span class="rounded-control bg-raised px-2 py-0.5 text-xs text-success">
					Same protocol
				</span>
			{/if}
			<span class="text-soft">
				{previous.session.week} · {formatDate(previous.session.date, {
					day: 'numeric',
					month: 'short'
				})}
			</span>
		</summary>
		<ol class="grid gap-1 pt-2 text-soft">
			{#each previous.exercise.sets as set, i (set.id)}
				<li>
					{i + 1}.
					{set.status === 'done'
						? `${set.weight === null ? '–' : shown(set.weight)} ${unit()} × ${set.reps ?? '–'}${set.rpe === null ? '' : ` @${set.rpe} RPE`}`
						: 'Skipped'}
				</li>
			{/each}
		</ol>
	</details>
{/if}
