<script lang="ts">
	import { z } from 'zod';
	import { inviteIn, isInvite } from '#lib/domain/coaching/invite.ts';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { store } from '#lib/store/db.svelte.ts';
	import { supabase } from '#lib/store/supabase/supabase.ts';

	const token = inviteIn(location.search);
	const invite = token && isInvite(token) ? token : null;
	// Someone arriving through an invite most likely has no account yet.
	let creating = $state(!!invite);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let failure = $state('');
	let message = $state('');
	// A reset link that works signs in and never gets here.
	const expired = new URLSearchParams(location.search).has('reset');
	const deleted = new URLSearchParams(location.search).has('deleted');

	async function reset(button: HTMLButtonElement) {
		const email = z.email().safeParse(new FormData(button.form!).get('email'));
		failure = message = '';
		errors = email.success ? {} : { email: 'Enter your email address' };
		if (!email.success) return;
		busy = true;
		const { error } = await supabase!.auth.resetPasswordForEmail(email.data, {
			redirectTo: `${location.origin}/?reset`
		});
		busy = false;
		if (error) failure = error.message;
		else message = 'If that address has an account, a reset link is on its way.';
	}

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
			? await supabase!.auth.signUp({
					email,
					password,
					options: { data: { name, ...(invite && { invite }) } }
				})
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
	{#if deleted}
		<p role="status" class="text-sm text-success">Your account and its data were deleted.</p>
	{/if}
	{#if invite}
		<p class="text-sm text-soft">
			Your coach invited you. {creating ? 'Create an account' : 'Sign in'} to connect. Your coach will
			then see your training log and videos.
		</p>
	{/if}
	{#if creating}
		<label class="field">
			Name<input class="input" name="name" autocomplete="name" maxlength="200" /><span
				class="text-error"
			>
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
	{#if expired}
		<p class="text-sm text-warning">That reset link no longer works. Ask for a new one.</p>
	{/if}
	{#if creating}
		<p class="text-sm text-soft">
			<!-- A new tab, so that what is filled in stays. -->
			Read how your data is used in the
			<a href="/privacy" target="_blank" class="underline">privacy notice</a>.
		</p>
	{/if}
	<button type="submit" class="btn btn-primary justify-center" disabled={busy}>
		{creating ? 'Create account' : 'Sign in'}
	</button>
	{#if !creating}
		<button
			type="button"
			class="min-h-8 cursor-pointer justify-self-center rounded-control text-sm text-soft underline hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
			disabled={busy}
			onclick={(e) => reset(e.currentTarget)}
		>
			Forgot password?
		</button>
	{/if}
	<p role="alert" class="text-sm text-error">{failure}</p>
	<p role="status" class="text-sm text-success">{message}</p>
	<button
		type="button"
		class="btn justify-center"
		onclick={() => ((creating = !creating), (errors = {}), (failure = message = ''))}
	>
		{creating ? 'I already have an account' : 'Create an account'}
	</button>
</form>
