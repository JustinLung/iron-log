<!-- Old links name a program. This finds a block of it and goes there. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Empty from '#lib/components/ui/Empty.svelte';
	import { today } from '#lib/domain/date.ts';
	import { currentBlock } from '#lib/domain/training/program.ts';
	import { store } from '#lib/store/db.svelte.ts';

	const program = $derived(store.db.programs.find((p) => p.id === page.params.id));
	const target = $derived.by(() => {
		if (!program) return;
		// A link to one day goes to the block that has it.
		const day = page.url.searchParams.get('day');
		return (
			program.blocks.find((b) => b.weeks.some((w) => w.days.some((d) => d.id === day))) ??
			currentBlock([program], today())?.block
		);
	});

	$effect(() => {
		if (target) goto(`/blocks/${target.id}${page.url.search}`, { replaceState: true });
	});
</script>

{#if !target}
	<Empty title="That block no longer exists.">
		<a href="/blocks/overview" class="btn">Block overview</a>
	</Empty>
{/if}
