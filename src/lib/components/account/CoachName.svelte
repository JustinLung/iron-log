<script lang="ts">
	import { z } from 'zod';
	import { store } from '#lib/store/db.svelte.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';

	const schema = z.object({ coachName: z.string().trim().min(2, 'Enter your name') });

	let errors = $state<Record<string, string>>({});
	let failure = $state('');
	let saved = $state(false);
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		failure = '';
		saved = false;
		if (!result.data) return;
		busy = true;
		try {
			await store.rename(result.data.coachName);
			saved = true;
		} catch (error) {
			// Without the migration the database refuses the write.
			failure =
				(error as { code?: string }).code === '42501'
					? 'Changing your name needs database migration 0009.'
					: 'Your name could not be saved. Check your connection and try again.';
		} finally {
			busy = false;
		}
	}
</script>

<form
	class="panel grid w-full max-w-2xl gap-3 text-left"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	oninput={() => (saved = false)}
	novalidate
>
	<label class="field">
		Your name, as your athletes see it<input
			class="input"
			name="coachName"
			autocomplete="name"
			value={store.account?.name}
		/><span class="text-error">{errors.coachName}</span>
	</label>
	<div class="flex items-center gap-3">
		<button type="submit" class="btn btn-primary" disabled={busy}>Save name</button>
		<p role="status" class="text-sm text-success">{saved ? 'Name saved.' : ''}</p>
	</div>
	<p role="alert" class="text-sm text-error">{failure}</p>
</form>
