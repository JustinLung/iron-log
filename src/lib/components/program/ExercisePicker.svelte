<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import type { Component } from 'svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import { searchExercises } from '#lib/domain/training/search.ts';
	import { store } from '#lib/store/db.svelte.ts';

	type Props = {
		/** Names the dialog and, for screen readers, the button. */
		label: string;
		text?: string;
		icon?: Component<{ size?: number }>;
		onpick: (id: string) => void;
	};
	let { label, text = 'Add an exercise', icon: Icon = Plus, onpick }: Props = $props();

	const LIMIT = 40;
	let open = $state(false);
	let query = $state('');
	const matches = $derived(searchExercises(store.exercises, query));

	function pick(id: string) {
		onpick(id);
		open = false;
	}
</script>

<button
	type="button"
	class="btn justify-self-start"
	aria-label={label}
	onclick={() => ((query = ''), (open = true))}
>
	<Icon size={16} />{text}
</button>

<Modal bind:open title={label}>
	<div class="grid gap-3">
		<!-- svelte-ignore a11y_autofocus (the dialog was opened to search) -->
		<input
			class="input"
			type="search"
			aria-label="Search exercises"
			placeholder="Search name, muscle or equipment"
			autofocus
			bind:value={query}
		/>
		<p class="text-[0.8125rem] text-soft" role="status">
			{matches.length > LIMIT
				? `Showing ${LIMIT} of ${matches.length}, type to narrow`
				: `${matches.length} found`}
		</p>
		<ul class="h-80 overflow-y-auto">
			{#each matches.slice(0, LIMIT) as exercise (exercise.id)}
				<li>
					<button
						type="button"
						class="block min-h-11 w-full cursor-pointer rounded-control px-3 py-2 text-left hover:bg-raised"
						onclick={() => pick(exercise.id)}
					>
						<span class="block text-sm">{exercise.name}</span>
						<span class="block text-[0.8125rem] text-soft">
							{exercise.muscles}, {exercise.equipment.toLowerCase()}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</div>
</Modal>
