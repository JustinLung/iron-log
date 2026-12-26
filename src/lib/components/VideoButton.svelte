<script lang="ts">
	import Alert from '@lucide/svelte/icons/triangle-alert';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import Play from '@lucide/svelte/icons/play';
	import Upload from '@lucide/svelte/icons/video';
	import Comments from './Comments.svelte';
	import Confirm from './Confirm.svelte';
	import Modal from './Modal.svelte';
	import type { SetVideo } from '$lib/domain/types';
	import type { Target } from '$lib/domain/uploads';
	import { videoProblem, VIDEO_TYPES } from '$lib/domain/video';
	import { store } from '$lib/store/db.svelte';
	import { deleteVideos, videoUrl } from '$lib/store/videos';

	/**
	 * Upload for whoever may add this video, playback for both. `holder` is the set, record or
	 * exercise it is on, and `target` how to find that again. `label` names it; with `text`, the
	 * watch button shows it instead of being an icon alone.
	 */
	type Props = {
		holder: { video?: SetVideo };
		target: Target;
		label: string;
		text?: string;
		canEdit?: boolean;
		/** Whether the two sides can talk under the video. */
		comments?: boolean;
	};
	let { holder, target, label, text, canEdit = !store.isCoach, comments = false }: Props = $props();

	const queued = $derived(store.uploads.find(store.workspace.activeId, target));
	const sending = $derived(queued ? (store.uploads.progress[queued.id] ?? 0) : 0);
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
		const id = watching ? holder.video?.id : undefined;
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
		try {
			await store.addVideo(store.workspace.activeId, target, file, {
				onprogress: (f) => (progress = f)
			});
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
		}
	}

	async function remove() {
		const id = holder.video?.id;
		const athlete = store.workspace.activeId;
		if (!id) return;
		try {
			await deleteVideos(athlete, [id]);
			store.forgetComments([id]);
			watching = false;
			holder.video = undefined;
		} catch {
			fail('The video could not be removed. Check your connection and try again.');
		}
	}
</script>

{#if holder.video}
	<button
		type="button"
		class={['btn', { 'btn-icon': !text }]}
		aria-label="Watch video, {label}"
		onclick={() => (watching = true)}
	>
		<Play size={15} class="text-accent" />{text}
	</button>
{:else if queued}
	<button
		type="button"
		class={['btn btn-ghost', { 'btn-icon': !text }]}
		aria-label="Video waiting to upload, {label}"
		onclick={() =>
			fail(
				queued.problem ??
					'Kept on this device and uploading. You can close the app; it carries on next time.'
			)}
	>
		{#if queued.problem}
			<Alert size={15} class="text-error" />
		{:else}
			<span class="text-xs tabular-nums">{Math.round(sending * 100)}%</span>
		{/if}
	</button>
{:else if canEdit}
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
					<a href={url} download={holder.video?.name} class="underline">Download it</a> instead.
				</p>
			{/if}
		{:else}
			<p role="status" class="text-soft">Loading video</p>
		{/if}
		{#if holder.video}
			<p class="text-[0.8125rem] break-all text-soft">
				{holder.video.name}, {(holder.video.size / 1024 / 1024).toFixed(1)} MB
			</p>
		{/if}
		{#if comments && holder.video && watching}<Comments videoId={holder.video.id} />{/if}
		{#if canEdit}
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

<Modal bind:open={failed} title="Video">
	<div class="grid gap-3">
		<p role="alert">{error}</p>
		{#if queued}
			<button
				type="button"
				class="btn btn-danger justify-self-end"
				onclick={() => (store.uploads.discard(queued.id), (failed = false))}
			>
				Discard this video
			</button>
		{/if}
	</div>
</Modal>

<Confirm
	bind:open={removing}
	title="Remove this video?"
	body={comments
		? 'The video and its comments are deleted. This cannot be undone.'
		: 'The video is deleted. This cannot be undone.'}
	action="Remove video"
	danger
	onconfirm={remove}
/>
