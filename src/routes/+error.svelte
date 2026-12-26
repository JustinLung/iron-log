<script lang="ts">
	import { page } from '$app/state';
</script>

<h1 class="text-2xl">{page.status === 404 ? 'Page not found' : 'Something broke'}</h1>
<p class="text-soft">{page.error?.message}</p>
<a href="/" class="btn justify-self-start">Back to the dashboard</a>
