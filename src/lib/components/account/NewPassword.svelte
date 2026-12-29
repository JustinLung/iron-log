<script lang="ts">
	import { z } from 'zod';
	import { goto } from '$app/navigation';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { supabase } from '#lib/store/supabase/supabase.ts';

	/** Where a reset link lands: it has already signed the visitor in. */
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let failure = $state('');

	const schema = z.object({ password: z.string().min(8, 'Use at least 8 characters') });

	async function submit(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		failure = '';
		if (!result.data) return;
		busy = true;
		const { error } = await supabase!.auth.updateUser({ password: result.data.password });
		busy = false;
		if (error) return void (failure = error.message);
		await goto('/', { replace: true });
		await store.loadRemote();
	}
</script>

<form
	class="panel grid w-full max-w-sm gap-3 text-left"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	novalidate
>
	<h1 class="text-2xl">Choose a new password</h1>
	<label class="field">
		New password<input
			class="input"
			type="password"
			name="password"
			autocomplete="new-password"
		/><span class="text-error">{errors.password}</span>
	</label>
	<button type="submit" class="btn btn-primary justify-center" disabled={busy}>
		Save password
	</button>
	<p role="alert" class="text-sm text-error">{failure}</p>
</form>
