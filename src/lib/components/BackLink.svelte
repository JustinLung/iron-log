<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
</script>

<!-- Below lg the sidebar is hidden, and an installed app has no browser back button. -->
<a href="/" class="btn btn-ghost justify-self-start lg:hidden">
	<ArrowLeft size={16} aria-hidden="true" />Dashboard
</a>
