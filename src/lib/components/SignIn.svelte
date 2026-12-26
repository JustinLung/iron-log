<script lang="ts">
	import { z } from 'zod';
	import { linkErrors, parseForm } from '$lib/forms';
	import { store } from '$lib/store/db.svelte';
	import { supabase } from '$lib/store/supabase';

	let creating = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let failure = $state('');
	let message = $state('');

	const schema = $derived(
		z.object({
			name: creating ? z.string().trim().min(2, 'Enter your name') : z.string().default(''),
			email: z.email('Enter your email address'),
			password: creating
				? z.string().min(8, 'Use at least 8 characters')
				: z.string().min(1, 'Enter your password')
		})
	);

	async function submit(event: SubmitEvent) {
		const result = parseForm(event, schema);
		errors = result.errors;
		failure = message = '';
		if (!result.data) return;
		const { name, email, password } = result.data;
		busy = true;
		const { data, error } = creating
			? await supabase!.auth.signUp({ email, password, options: { data: { name } } })
			: await supabase!.auth.signInWithPassword({ email, password });
		busy = false;
		if (error) failure = error.message;
		else if (data.session) await store.loadRemote();
		else message = 'Check your email to confirm the address, then sign in.';
	}
</script>

<form
	class="panel grid w-full max-w-sm gap-3 text-left"
	onsubmit={submit}
	{@attach linkErrors(errors)}
	novalidate
>
	<h1 class="text-2xl">{creating ? 'Create your account' : 'Sign in'}</h1>
	{#if creating}
		<label class="field">
			Name<input class="input" name="name" autocomplete="name" /><span class="text-error">
				{errors.name}
			</span>
		</label>
	{/if}
	<label class="field">
		Email<input class="input" type="email" name="email" autocomplete="email" /><span
			class="text-error"
		>
			{errors.email}
		</span>
	</label>
	<label class="field">
		Password<input
			class="input"
			type="password"
			name="password"
			autocomplete={creating ? 'new-password' : 'current-password'}
		/><span class="text-error">{errors.password}</span>
	</label>
	<button type="submit" class="btn btn-primary justify-center" disabled={busy}>
		{creating ? 'Create account' : 'Sign in'}
	</button>
	<p role="alert" class="text-sm text-error">{failure}</p>
	<p role="status" class="text-sm text-success">{message}</p>
	<button
		type="button"
		class="btn btn-ghost justify-center"
		onclick={() => ((creating = !creating), (errors = {}), (failure = message = ''))}
	>
		{creating ? 'I already have an account' : 'Create an account'}
	</button>
</form>
