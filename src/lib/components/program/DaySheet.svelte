<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import FastForward from '@lucide/svelte/icons/fast-forward';
	import CheckIn from '#lib/components/workout/CheckIn.svelte';
	import CompletedBadge from '#lib/components/ui/CompletedBadge.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import { finishSession } from '#lib/domain/training/log.ts';
	import type { Day } from '#lib/domain/types.ts';
	import { store } from '#lib/store/db.svelte.ts';

	let { day, onclose }: { day: Day; onclose: () => void } = $props();

	const session = $derived(store.db.sessions.find((s) => s.dayId === day.id));
	const pending = $derived(
		!session || session.exercises.some((e) => e.sets.some((s) => s.status === 'pending'))
	);
	let open = $state(true);
	let confirming = $state(false);

	/** Opening the sheet starts nothing: the workout begins with the first thing entered. */
	function ensure() {
		const id = store.startSession(day.id);
		return store.db.sessions.find((s) => s.id === id)!;
	}

	const finish = () => finishSession(ensure(), Date.now());
</script>

<Modal bind:open onclosed={onclose} title={day.name} sheet>
	<div class="grid gap-3">
		<CheckIn {session} {ensure} />
		{#if session?.status === 'completed'}
			<p><CompletedBadge /></p>
		{:else if !store.isCoach}
			{#if pending}
				<button type="button" class="btn text-warning" onclick={() => (confirming = true)}>
					<FastForward size={16} />Skip remaining exercises
				</button>
			{:else}
				<button type="button" class="btn btn-primary" onclick={finish}>
					<Check size={16} />Finish day
				</button>
			{/if}
		{/if}
	</div>
</Modal>

<Confirm
	bind:open={confirming}
	title="Skip the remaining exercises?"
	body="Sets you have not ticked off are marked as skipped, and the day counts as completed."
	action="Skip and finish"
	onconfirm={finish}
/>
