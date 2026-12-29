<script lang="ts">
	import { onMount } from 'svelte';
	import { z } from 'zod';
	import { linkErrors, parseForm } from '#lib/utils/forms.ts';
	import { checkPassword, currentEmail } from '#lib/store/supabase/auth.ts';
	import { supabase } from '#lib/store/supabase/supabase.ts';

	let email = $state('');
	onMount(async () => (email = await currentEmail()));

	const current = z.string().min(1, 'Enter your current password');
	const emailSchema = z.object({ email: z.email('Enter your new email address'), current });
	const passwordSchema = z.object({
		password: z.string().min(8, 'Use at least 8 characters'),
		current
	});

	let busy = $state(false);
	let emailErrors = $state<Record<string, string>>({});
	let emailResult = $state({ failure: '', message: '' });
	let passwordErrors = $state<Record<string, string>>({});
	let passwordResult = $state({ failure: '', message: '' });

	async function changeEmail(event: SubmitEvent) {
		const form = event.currentTarget as HTMLFormElement;
		const result = parseForm(event, emailSchema);
		emailErrors = result.errors;
		emailResult = { failure: '', message: '' };
		if (!result.data) return;
		busy = true;
		let failure = await checkPassword(result.data.current);
		if (!failure) {
			const { data, error } = await supabase!.auth.updateUser({ email: result.data.email });
			failure = error?.message ?? '';
			if (data.user) {
				form.reset();
				// Without email confirmation the address changes at once.
				const waiting = data.user.new_email;
				email = data.user.email ?? email;
				emailResult.message = waiting
					? `Open the link sent to ${waiting}. If your current address gets one too, open both.`
					: 'Email changed.';
			}
		}
		emailResult.failure = failure;
		busy = false;
	}

	async function changePassword(event: SubmitEvent) {
		const form = event.currentTarget as HTMLFormElement;
		const result = parseForm(event, passwordSchema);
		passwordErrors = result.errors;
		passwordResult = { failure: '', message: '' };
		if (!result.data) return;
		busy = true;
		let failure = await checkPassword(result.data.current);
		if (!failure) {
			const { error } = await supabase!.auth.updateUser({
				password: result.data.password,
				// Checked by the server too, on a project that requires it.
				current_password: result.data.current
			});
			failure = error?.message ?? '';
			if (!error) {
				form.reset();
				passwordResult.message = 'Password changed.';
			}
		}
		passwordResult.failure = failure;
		busy = false;
	}
</script>

<section class="panel grid w-full max-w-2xl gap-6 text-left" aria-labelledby="login">
	<div class="grid gap-1">
		<h2 id="login">Email and password</h2>
		<p class="text-soft">You sign in as {email}.</p>
	</div>

	<form class="grid gap-3" onsubmit={changeEmail} {@attach linkErrors(emailErrors)} novalidate>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="field">
				New email<input class="input" type="email" name="email" autocomplete="email" /><span
					class="text-error"
				>
					{emailErrors.email}
				</span>
			</label>
			<label class="field">
				Current password, to change email<input
					class="input"
					type="password"
					name="current"
					autocomplete="current-password"
				/><span class="text-error">{emailErrors.current}</span>
			</label>
		</div>
		<div><button type="submit" class="btn" disabled={busy}>Change email</button></div>
		<p role="alert" class="text-sm text-error">{emailResult.failure}</p>
		<p role="status" class="text-sm text-success">{emailResult.message}</p>
	</form>

	<form
		class="grid gap-3"
		onsubmit={changePassword}
		{@attach linkErrors(passwordErrors)}
		novalidate
	>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="field">
				New password<input
					class="input"
					type="password"
					name="password"
					autocomplete="new-password"
				/><span class="text-error">{passwordErrors.password}</span>
			</label>
			<label class="field">
				Current password, to change password<input
					class="input"
					type="password"
					name="current"
					autocomplete="current-password"
				/><span class="text-error">{passwordErrors.current}</span>
			</label>
		</div>
		<div><button type="submit" class="btn" disabled={busy}>Change password</button></div>
		<p role="alert" class="text-sm text-error">{passwordResult.failure}</p>
		<p role="status" class="text-sm text-success">{passwordResult.message}</p>
	</form>
</section>
