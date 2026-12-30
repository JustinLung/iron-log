<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { staggerIn } from '#lib/utils/motion.ts';

	type Props = { open: boolean; children: Snippet };
	let { open = $bindable(), children }: Props = $props();
	let dialog: HTMLDialogElement;

	$effect(() => {
		if (open && !dialog.open) {
			dialog.showModal();
			// Or showModal leaves the logo link focused, which draws a ring round it.
			dialog.focus();
		}
		if (!open && dialog.open) dialog.close();
		if (open) return staggerIn([...dialog.querySelectorAll('nav p, a')]);
	});
</script>

<!-- The panel fills the dialog, so a click that targets the dialog itself is on the backdrop. -->
<dialog
	tabindex="-1"
	bind:this={dialog}
	onclose={() => (open = false)}
	onclick={(event) => event.target === dialog && (open = false)}
	aria-label="Menu"
	class="m-0 h-svh max-h-none w-64 max-w-[85vw] -translate-x-full border-r border-line bg-sidebar p-0 text-ink outline-none transition-[translate,overlay,display] transition-discrete duration-200 ease-out backdrop:bg-scrim open:translate-x-0 starting:open:-translate-x-full"
>
	<div class="flex h-full flex-col gap-4 p-3 pb-[calc(2rem+env(safe-area-inset-bottom))]">
		<div class="flex items-center justify-between gap-2">
			<a href="/" class="px-1.5 font-semibold tracking-tight" aria-label="IRONLOG home">
				IRON<span class="text-accent">LOG</span>
			</a>
			<button
				type="button"
				class="btn btn-icon"
				aria-label="Close menu"
				onclick={() => (open = false)}
			>
				<X size={16} />
			</button>
		</div>
		{@render children()}
	</div>
</dialog>
