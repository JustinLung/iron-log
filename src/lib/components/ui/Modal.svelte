<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { untrack, type Snippet } from 'svelte';

	type Props = {
		open: boolean;
		title: string;
		sheet?: boolean;
		/** Runs once the closing animation is over. */
		onclosed?: () => void;
		children: Snippet;
	};
	let { open = $bindable(), title, sheet, onclosed, children }: Props = $props();
	let dialog = $state<HTMLDialogElement>();
	// The dialog stays up, with its content, while it animates away.
	let closing = $derived(!open && untrack(() => !!dialog?.open));

	$effect(() => {
		if (open && !dialog!.open) dialog!.showModal();
	});
</script>

<dialog
	bind:this={dialog}
	oncancel={(e) => {
		e.preventDefault();
		open = false;
	}}
	onanimationend={(e) => e.target === dialog && closing && dialog.close()}
	onclose={() => {
		open = false;
		closing = false;
		onclosed?.();
	}}
	aria-label={title}
	class={[
		'border border-line bg-card p-5 text-ink backdrop:bg-scrim',
		sheet
			? 'sheet mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-[min(64rem,100%)] rounded-t-panel border-b-0'
			: 'm-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] rounded-panel',
		{ closing }
	]}
>
	<div class="mb-4 flex items-center justify-between gap-4">
		<h2 class="text-lg">{title}</h2>
		<button
			type="button"
			class="btn btn-ghost btn-icon"
			aria-label="Close"
			onclick={() => (open = false)}
		>
			<X size={16} />
		</button>
	</div>
	{#if open || closing}{@render children()}{/if}
</dialog>

<style>
	/* Durations and curves follow spec/motion.md. */
	dialog[open] {
		--from: translateY(12px);
		animation: enter 200ms var(--ease-out);
	}
	dialog[open]::backdrop {
		animation: fade 200ms var(--ease-out);
	}
	dialog.sheet[open] {
		--from: translateY(100%);
		animation-duration: 300ms;
	}
	dialog.closing[open] {
		pointer-events: none;
		animation: leave 180ms var(--ease-in) forwards;
	}
	dialog.closing[open]::backdrop {
		animation: unfade 180ms var(--ease-in) forwards;
	}
	@keyframes enter {
		from {
			opacity: 0;
			transform: var(--from);
		}
	}
	@keyframes leave {
		to {
			opacity: 0;
			transform: var(--from);
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	@keyframes unfade {
		to {
			opacity: 0;
		}
	}
</style>
