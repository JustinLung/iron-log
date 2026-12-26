<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { formatDate } from '$lib/domain/date';
	import { commentSchema } from '$lib/domain/types';
	import { store } from '$lib/store/db.svelte';

	/** The thread under one video, written from both sides. */
	let { videoId }: { videoId: string } = $props();

	let text = $state('');
	let error = $state('');
	const me = $derived(store.isCoach ? 'coach' : 'athlete');
	const thread = $derived(
		store.db.comments
			.filter((c) => c.videoId === videoId)
			.toSorted((a, b) => a.createdAt - b.createdAt)
	);
	const names = $derived({
		coach: store.isCoach ? 'You' : 'Coach',
		athlete: store.isCoach ? store.db.athlete.name : 'You'
	});

	const day = (at: number) => formatDate(new Date(at).toLocaleDateString('sv'));

	function post(event: SubmitEvent) {
		event.preventDefault();
		const result = commentSchema.shape.text.safeParse(text);
		error = result.success ? '' : result.error.issues[0].message;
		if (!result.success) return;
		store.addComment(videoId, result.data);
		text = '';
	}
</script>

<section class="grid gap-2" aria-label="Comments">
	<h3 class="text-sm font-medium">Comments</h3>
	{#if !store.canComment}
		<p class="text-sm text-soft">Comments need the newest database migration.</p>
	{:else}
		<ul class="grid gap-2">
			{#each thread as comment (comment.id)}
				<li class="flex items-start gap-2 rounded-control bg-raised p-2 text-sm">
					<p class="min-w-0 flex-1 break-words whitespace-pre-line">
						<span class="block text-[0.8125rem] text-soft">
							{names[comment.author]}, {day(comment.createdAt)}
						</span>
						{comment.text}
					</p>
					<!-- Your own, and as the athlete the coach's too: it is your video. -->
					{#if comment.author === me || !store.isCoach}
						<button
							type="button"
							class="btn btn-ghost btn-icon"
							aria-label="Delete comment: {comment.text.slice(0, 40)}"
							onclick={() => store.removeComment(comment.id)}
						>
							<X size={16} />
						</button>
					{/if}
				</li>
			{:else}
				<li class="text-sm text-soft">No comments yet.</li>
			{/each}
		</ul>
		<form class="grid gap-2" onsubmit={post}>
			<textarea
				class="input field-sizing-content"
				rows="2"
				aria-label="Add a comment"
				aria-invalid={!!error}
				placeholder="Add a comment"
				bind:value={text}></textarea>
			<p class="text-[0.8125rem] text-error" aria-live="polite">{error}</p>
			<button type="submit" class="btn justify-self-end">Post comment</button>
		</form>
	{/if}
</section>
