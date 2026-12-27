<script lang="ts">
	import Modal from './Modal.svelte';

	type Props = {
		open: boolean;
		title: string;
		body: string;
		action: string;
		danger?: boolean;
		onconfirm: () => void;
	};
	let { open = $bindable(), title, body, action, danger, onconfirm }: Props = $props();
</script>

<Modal bind:open {title}>
	<p class="mb-5 text-soft">{body}</p>
	<div class="flex justify-end gap-2">
		<button type="button" class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
		<button
			type="button"
			class="btn {danger ? 'btn-danger' : 'btn-primary'}"
			onclick={() => {
				open = false;
				onconfirm();
			}}
		>
			{action}
		</button>
	</div>
</Modal>
