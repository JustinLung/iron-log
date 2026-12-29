<script lang="ts">
	import { PUBLIC_PRIVACY_CONTACT } from '$app/env/public';

	/** Who answers for the data, set per deployment. */
	const contact = PUBLIC_PRIVACY_CONTACT;
</script>

<article class="panel grid w-full max-w-2xl gap-3 text-left">
	<h1 class="text-2xl">Privacy notice</h1>

	<h2>What is stored</h2>
	<p class="text-soft">
		Your name, email address and password (kept only as a hash). As an athlete also your sex, weight
		class and bodyweight, your training blocks, workouts, records and competitions, the check-ins
		about how you feel and sleep, and the videos, notes and comments you add. It is used to run your
		training log, and for nothing else. There is no advertising or analytics.
	</p>

	<h2>Who sees it</h2>
	<p class="text-soft">
		A coach you connect to sees your profile, training log, check-ins and videos, and can write your
		training blocks, until either of you disconnects. Supabase stores the data and handles sign-in,
		and Vercel serves the app. Both act on our behalf.
	</p>

	<h2>On your device</h2>
	<p class="text-soft">
		The app keeps you signed in and keeps a copy of your log in this browser, so that it works
		offline. Signing out removes that copy.
	</p>

	<h2>How long, and your choices</h2>
	<p class="text-soft">
		Data is kept until you delete it. In Settings you can export your log (videos are not included),
		change your email and password, and delete your account with its log and videos. What a coach
		added to an athlete's log stays in that log. Our providers may hold backups and server logs for
		a limited time after. You can also ask for a copy, a correction or deletion, object to how your
		data is used, and complain to your data protection authority.
	</p>

	<h2>Contact</h2>
	<p class="text-soft">
		{contact
			? `Questions and requests: ${contact}.`
			: 'Send questions and requests to whoever invited you to this IRONLOG.'}
	</p>

	<div><a href="/" class="btn">Back to IRONLOG</a></div>
</article>
