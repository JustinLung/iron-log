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

	/** Where the press began, so that a drag which ends outside does not close the dialog. */
	let pressedOutside = false;

	/** The backdrop reports the dialog as its target, and so does the dialog's own padding. */
	function outside(e: MouseEvent) {
		if (e.target !== dialog) return false;
		const box = dialog.getBoundingClientRect();
		return (
			e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
		);
	}
</script>

<dialog
	bind:this={dialog}
	onpointerdown={(e) => (pressedOutside = outside(e))}
	onclick={(e) => {
		if (pressedOutside && outside(e)) open = false;
	}}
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
			? 'sheet mx-auto mt-auto mb-0 max-h-[88svh] w-full max-w-[min(64rem,100%)] rounded-t-panel border-b-0 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
			: 'm-auto max-h-[calc(100svh-2rem)] w-[min(34rem,calc(100%-2rem))] rounded-panel',
		{ closing }
	]}
>
	<div class="mb-4 flex items-center justify-between gap-4">
		<h2 class="text-lg">{title}</h2>
		<button type="button" class="btn btn-icon" aria-label="Close" onclick={() => (open = false)}>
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
