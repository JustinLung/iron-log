<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, children }: { title: string; children?: Snippet } = $props();
</script>

<div class="grid justify-items-start gap-3 py-6">
	<p class="text-soft">{title}</p>
	{@render children?.()}
</div>
