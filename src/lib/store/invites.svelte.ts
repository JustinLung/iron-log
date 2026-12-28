/** Invite links: what an athlete is asked about their coach, and what came of it. */
/* eslint-disable svelte/prefer-svelte-reactivity -- bookkeeping, never rendered */
import {
	checkInvite,
	forgetSignupInvite,
	joinCoach,
	noFunction,
	signupInvite
} from './supabase/remote';
import type { Account } from './supabase/remote';
import { inviteIn, isInvite } from '$lib/domain/coaching/invite';

/** An invite link not yet answered, so that a reload or a bad connection does not lose it. */
const INVITE = 'ironlog:invite';

/** An invite link waiting for the athlete to say yes or no. */
export type Invitation = { token: string; coach: string; signup: boolean };

export class Invites {
	/** The invite to ask the athlete about. */
	invitation = $state.raw<Invitation | null>(null);
	/** What came of an invite link, until dismissed. */
	notice = $state('');
	/** How often an invite has connected a coach, for what shows the connection to read again. */
	joined = $state(0);
	/** The invite link the app was opened with. Kept here, as changing pages drops it. */
	private invite: string | null = null;
	/** Invites dealt with, so that they are not asked about again. */
	private used = new Set<string>();
	/** True when the database has not had migration 0006. */
	private noInvites = false;

	/** Picks up the link the app was opened with, or the one still unanswered. */
	take() {
		const opened = inviteIn(location.search);
		if (opened && !this.used.has(opened)) localStorage.setItem(INVITE, opened);
		this.invite = localStorage.getItem(INVITE);
	}

	/**
	 * Asks an athlete about the coach whose invite link they opened. It waits until they have set
	 * up their profile, a failure never keeps them out of their log, and `refresh` tries again.
	 */
	async offer(account: Account, hasProfile: () => Promise<boolean>) {
		if (account.role === 'coach') {
			if (!this.invite) return;
			this.settle(this.invite, false);
			this.notice = 'Invite links are for athletes. Send yours from the Athletes page.';
			return;
		}
		if (this.invitation || this.noInvites || !(await hasProfile())) return;
		try {
			const signup = await signupInvite();
			// The link opened last is asked about first.
			for (const token of [this.invite, signup]) {
				if (!token || this.used.has(token)) continue;
				const found = isInvite(token) ? await checkInvite(token) : null;
				if (found && !found.connected) {
					this.notice = '';
					this.invitation = { token, coach: found.coach, signup: token === signup };
					return;
				}
				this.settle(token, token === signup);
				this.notice = found
					? `You are already connected to ${found.coach}.`
					: 'That invite link does not work. Ask your coach for a new one.';
			}
		} catch (error) {
			this.report(error);
		}
	}

	async accept() {
		const invitation = this.invitation;
		if (!invitation) return;
		try {
			const coach = await joinCoach(invitation.token);
			this.settle(invitation.token, invitation.signup);
			this.invitation = null;
			if (coach) this.joined++;
			this.notice = coach
				? `You are connected to ${coach}, who can now see your training log and videos. You can disconnect on your profile.`
				: 'That invite link does not work. Ask your coach for a new one.';
		} catch (error) {
			// The question stays, to be answered again.
			this.report(error);
		}
	}

	decline() {
		if (!this.invitation) return;
		this.settle(this.invitation.token, this.invitation.signup);
		this.invitation = null;
		this.notice = '';
	}

	/** Drops the unanswered link kept on this device. */
	forget() {
		localStorage.removeItem(INVITE);
	}

	private settle(token: string, signup: boolean) {
		this.used.add(token);
		if (token === this.invite) {
			this.invite = null;
			this.forget();
		}
		// Not forgetting it only means being asked again.
		if (signup) void forgetSignupInvite().catch(() => {});
	}

	private report(error: unknown) {
		if (noFunction(error)) {
			this.noInvites = true;
			this.notice = 'Invite links are not set up here yet. Tell your coach.';
		} else if ((error as { code?: string }).code) {
			this.notice = 'You could not be connected to your coach. Try again later.';
		} else {
			this.notice = 'Could not connect to your coach. Check your connection; it is tried again.';
		}
	}
}
