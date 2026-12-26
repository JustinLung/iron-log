<script lang="ts">
	import Loader from '@lucide/svelte/icons/loader-circle';
	import Play from '@lucide/svelte/icons/play';
	import Upload from '@lucide/svelte/icons/video';
	import Comments from './Comments.svelte';
	import Confirm from './Confirm.svelte';
	import Modal from './Modal.svelte';
	import type { LoggedSet } from '$lib/domain/types';
	import { videoProblem, VIDEO_TYPES } from '$lib/domain/video';
	import { store, uid } from '$lib/store/db.svelte';
	import { deleteVideos, saveVideo, videoUrl } from '$lib/store/videos';

	/**
	 * Upload for the athlete, playback for both. `label` names the set; with `text`, the watch
	 * button shows it instead of being an icon alone.
	 */
	let { set, label, text }: { set: LoggedSet; label: string; text?: string } = $props();

	let busy = $state(false);
	let progress = $state(0);
	let watching = $state(false);
	let removing = $state(false);
	let failed = $state(false);
	let error = $state('');
	let url = $state('');
	let missing = $state(false);
	let unplayable = $state(false);

	$effect(() => {
		const id = watching ? set.video?.id : undefined;
		if (!id) return;
		let created = '';
		let closed = false;
		missing = unplayable = false;
		videoUrl(store.workspace.activeId, id)
			.catch(() => undefined)
			.then((address) => {
				if (closed) {
					if (address?.startsWith('blob:')) URL.revokeObjectURL(address);
				} else if (address) url = created = address;
				else missing = true;
			});
		return () => {
			closed = true;
			url = '';
			if (created.startsWith('blob:')) URL.revokeObjectURL(created);
		};
	});

	function fail(message: string) {
		error = message;
		failed = true;
	}

	async function upload(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const problem = videoProblem(file);
		if (problem) return fail(problem);
		busy = true;
		progress = 0;
		store.uploading++;
		const id = uid();
		try {
			await saveVideo(store.workspace.activeId, id, file, (f) => (progress = f));
			set.video = { id, name: file.name, size: file.size, addedAt: Date.now() };
		} catch (cause) {
			fail(
				!store.remote
					? 'The video could not be saved: browser storage is full or blocked.'
					: String(cause).includes('413')
						? 'The video is larger than your Supabase plan allows. The free plan stops at 50 MB.'
						: 'The upload failed. Check your connection and try again.'
			);
		} finally {
			busy = false;
			store.uploading--;
		}
	}

	async function remove() {
		const id = set.video?.id;
		const athlete = store.workspace.activeId;
		if (!id) return;
		try {
			await deleteVideos(athlete, [id]);
			store.forgetComments([id]);
			watching = false;
			set.video = undefined;
		} catch {
			fail('The video could not be removed. Check your connection and try again.');
		}
	}
</script>

{#if set.video}
	<button
		type="button"
		class={['btn', { 'btn-icon': !text }]}
		aria-label="Watch video, {label}"
		onclick={() => (watching = true)}
	>
		<Play size={15} class="text-accent" />{text}
	</button>
{:else if !store.isCoach}
	<label
		class="btn btn-ghost btn-icon has-focus-visible:outline-2 has-focus-visible:outline-accent"
		title="Add video"
	>
		{#if busy}
			{#if store.remote}
				<span class="text-xs tabular-nums">{Math.round(progress * 100)}%</span>
			{:else}
				<Loader size={15} class="motion-safe:animate-spin" />
			{/if}
		{:else}
			<Upload size={15} />
		{/if}
		<span class="sr-only">{busy ? 'Saving video' : 'Add video'}, {label}</span>
		<input
			type="file"
			accept={VIDEO_TYPES.join(',')}
			class="sr-only"
			disabled={busy}
			onchange={(e) => upload(e.currentTarget)}
		/>
	</label>
{/if}

<Modal bind:open={watching} title="Video, {label}">
	<div class="grid gap-3">
		{#if missing}
			<p>
				{store.remote
					? 'This video could not be loaded.'
					: 'This video is not stored in this browser.'}
			</p>
		{:else if url}
			<!-- svelte-ignore a11y_media_has_caption (a lifter's own training clip has no captions) -->
			<video
				src={url}
				controls
				playsinline
				class="max-h-[60dvh] w-full rounded-control bg-paper"
				onerror={() => (unplayable = true)}
			></video>
			{#if unplayable}
				<p role="alert" class="text-error">
					This browser cannot play the file.
					<a href={url} download={set.video?.name} class="underline">Download it</a> instead.
				</p>
			{/if}
		{:else}
			<p role="status" class="text-soft">Loading video</p>
		{/if}
		{#if set.video}
			<p class="text-[0.8125rem] break-all text-soft">
				{set.video.name}, {(set.video.size / 1024 / 1024).toFixed(1)} MB
			</p>
		{/if}
		{#if set.video && watching}<Comments videoId={set.video.id} />{/if}
		{#if !store.isCoach}
			<button
				type="button"
				class="btn btn-danger justify-self-end"
				onclick={() => (removing = true)}
			>
				Remove video
			</button>
		{/if}
	</div>
</Modal>

<Modal bind:open={failed} title="Video problem">
	<p role="alert">{error}</p>
</Modal>

<Confirm
	bind:open={removing}
	title="Remove this video?"
	body="The video and its comments are deleted. This cannot be undone."
	action="Remove video"
	danger
	onconfirm={remove}
/>
