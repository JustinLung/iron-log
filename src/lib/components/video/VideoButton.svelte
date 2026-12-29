<script lang="ts">
	import Alert from '@lucide/svelte/icons/triangle-alert';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import Play from '@lucide/svelte/icons/play';
	import Upload from '@lucide/svelte/icons/video';
	import Comments from './Comments.svelte';
	import Confirm from '#lib/components/ui/Confirm.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import type { SetVideo } from '#lib/domain/types.ts';
	import type { Target } from '#lib/domain/video/uploads.ts';
	import { FREE_PLAN_BYTES, videoProblem, VIDEO_TYPES } from '#lib/domain/video/video.ts';
	import { canShrink, shrink } from '#lib/store/video/shrink.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { videoUrl } from '#lib/store/video/videos.ts';
	import { keepAwake } from '#lib/utils/wake.ts';
	import X from '@lucide/svelte/icons/x';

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
	// Without a coach nothing can be added, but what is there can still be removed.
	const canAdd = $derived(canEdit && (store.isCoach || store.canFilm));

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
	/** A file over the free plan's limit, waiting for a choice. */
	let large = $state.raw<File>();
	let choosing = $state(false);
	let shrinking = $state(false);
	let shrinkAbort: AbortController | undefined;
	const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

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

	function pick(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		// With an account, a large file may be refused, so ask before sending it.
		const typed = VIDEO_TYPES.includes(file.type);
		if (store.remote && typed && file.size > FREE_PLAN_BYTES) {
			large = file;
			choosing = true;
		} else void add(file);
	}

	async function makeSmaller() {
		const file = large!;
		choosing = false;
		shrinking = busy = true;
		progress = 0;
		let smaller: File;
		const { signal } = (shrinkAbort = new AbortController());
		// A screen that locks itself would stall the conversion.
		const release = keepAwake();
		try {
			smaller = await shrink(file, (f) => (progress = f), signal);
		} catch {
			busy = false;
			if (signal.aborted) return;
			return fail('This browser could not make the video smaller. Trim it, or record at 720p.');
		} finally {
			shrinking = false;
			release();
		}
		await add(smaller);
	}

	async function add(file: File) {
		choosing = false;
		const problem = videoProblem(file);
		if (problem) {
			busy = false;
			return fail(problem);
		}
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
					: String(cause).includes('403')
						? 'The database refused this video. It takes video from athletes with a coach, up to 500 MB each.'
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
		store.forgetComments([id]);
		watching = false;
		holder.video = undefined;
		await store.removeVideos(athlete, [id]);
	}
</script>

{#if holder.video}
	<button
		type="button"
		class={['btn', { 'btn-icon': !text }]}
		aria-label="Watch video, {label}"
		onclick={() => (watching = true)}
	>
		<Play size={16} class="text-accent" />{text}
	</button>
{:else if queued}
	<button
		type="button"
		class={['btn', { 'btn-icon': !text }]}
		aria-label="Video waiting to upload, {label}"
		onclick={() =>
			fail(
				queued.problem ??
					'Kept on this device and uploading. You can close the app; it carries on next time.'
			)}
	>
		{#if queued.problem}
			<Alert size={16} class="text-error" />
		{:else}
			<span class="text-xs tabular-nums">{Math.round(sending * 100)}%</span>
		{/if}
	</button>
{:else if canAdd}
	<label
		class="btn btn-icon has-focus-visible:outline-2 has-focus-visible:outline-accent"
		title="Add video"
	>
		{#if busy}
			{#if store.remote || shrinking}
				<span class="text-xs tabular-nums">{Math.round(progress * 100)}%</span>
			{:else}
				<Loader size={16} class="motion-safe:animate-spin" />
			{/if}
		{:else}
			<Upload size={16} class="text-accent" />
		{/if}
		<span class="sr-only">
			{shrinking ? 'Making the video smaller' : busy ? 'Saving video' : 'Add video'}, {label}
		</span>
		<input
			type="file"
			accept={VIDEO_TYPES.join(',')}
			class="sr-only"
			disabled={busy}
			onchange={(e) => pick(e.currentTarget)}
		/>
	</label>
	{#if shrinking}
		<button
			type="button"
			class="btn btn-ghost btn-icon"
			aria-label="Cancel making the video smaller, {label}"
			onclick={() => shrinkAbort?.abort()}
		>
			<X size={16} />
		</button>
	{/if}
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
				{queued.problem ? 'Discard this video' : 'Cancel upload'}
			</button>
		{/if}
	</div>
</Modal>

<Modal bind:open={choosing} title="Large video">
	{#if large}
		<div class="grid gap-3">
			<p>
				This video is {megabytes(large.size)} MB. Supabase's free plan stops at
				{megabytes(FREE_PLAN_BYTES)} MB.
			</p>
			<div class="flex flex-wrap justify-end gap-2">
				<button type="button" class="btn" onclick={() => add(large!)}>Upload as it is</button>
				{#if canShrink()}
					<button type="button" class="btn btn-primary" onclick={makeSmaller}>
						Make it smaller (720p)
					</button>
				{/if}
			</div>
		</div>
	{/if}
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
