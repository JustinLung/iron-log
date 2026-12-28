<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { formatDate } from '$lib/domain/date';
	import { commentSchema, type VideoComment } from '$lib/domain/types';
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
	/** Signed out there are no accounts, so each side's comments are its own. */
	const mine = (c: VideoComment) =>
		c.author === me && (!store.account || c.authorId === store.account.id);
	const name = (c: VideoComment) => {
		if (c.author === 'athlete') return store.isCoach ? store.db.athlete.name : 'You';
		return mine(c) ? 'You' : 'Coach';
	};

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
							{name(comment)}, {day(comment.createdAt)}
						</span>
						{comment.text}
					</p>
					<!-- Your own, and as the athlete the coach's too: it is your video. -->
					{#if mine(comment) || !store.isCoach}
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
