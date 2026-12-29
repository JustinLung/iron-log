<script lang="ts">
	import { z } from 'zod';
	import Modal from '#lib/components/ui/Modal.svelte';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { checkPassword } from '#lib/store/supabase/auth.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { noFunction } from '#lib/store/supabase/remote.ts';

	const schema = z.object({ password: z.string().min(1, 'Enter your password') });

	let open = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let failure = $state('');

	async function submit(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		failure = '';
		if (!result.data) return;
		busy = true;
		failure = await checkPassword(result.data.password);
		if (!failure) {
			try {
				await store.deleteAccount();
			} catch (error) {
				failure = noFunction(error)
					? 'Deleting accounts needs database migration 0010. Nothing was deleted.'
					: 'Your account could not be deleted. Some videos may already be gone. Check your connection and try again.';
			}
		}
		busy = false;
	}
</script>

<section class="panel grid w-full max-w-2xl gap-3 text-left" aria-labelledby="delete">
	<h2 id="delete">Delete account</h2>
	<p class="text-soft">
		Removes your account, your training log and your videos for good. Export first what you want to
		keep.
	</p>
	<div>
		<button
			type="button"
			class="btn btn-danger"
			onclick={() => ((open = true), (errors = {}), (failure = ''))}
		>
			Delete account
		</button>
	</div>
</section>

<Modal bind:open title="Delete your account?">
	<form class="grid gap-3" onsubmit={submit} {@attach linkErrors(errors)} novalidate>
		<p class="text-soft">
			{store.account?.role === 'coach'
				? 'Your athletes keep their logs, including the training blocks, comments and exercise videos you added.'
				: 'Your log, training blocks and videos are removed, and your coach can no longer see them.'}
			This cannot be undone.
		</p>
		<label class="field">
			Your password<input
				class="input"
				type="password"
				name="password"
				autocomplete="current-password"
			/><span class="text-error">{errors.password}</span>
		</label>
		<p role="alert" class="text-sm text-error">{failure}</p>
		<div class="flex justify-end gap-2">
			<button type="button" class="btn" onclick={() => (open = false)}>Cancel</button>
			<button type="submit" class="btn btn-danger" disabled={busy}>Delete for good</button>
		</div>
	</form>
</Modal>
