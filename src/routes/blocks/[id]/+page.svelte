<script lang="ts">
	import { page } from '$app/state';
	import BlockScreen from '#lib/components/program/BlockScreen.svelte';
</script>

<BlockScreen id={page.params.id} />
