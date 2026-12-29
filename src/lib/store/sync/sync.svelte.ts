/**
 * Gets edits to the database: works out what has changed, keeps it on this device until it is
 * there, sends it, and settles what was also changed elsewhere.
 */
/* eslint-disable svelte/prefer-svelte-reactivity -- bookkeeping, never rendered */
import { readCurrent, send } from '../supabase/remote';
import { supabase } from '../supabase/supabase';
import {
	applyChanges,
	parseOutbox,
	sameChange,
	serializeOutbox,
	updateOutbox,
	type Outbox
} from '#lib/domain/sync/outbox.ts';
import { combine, sendAll, type Conflict, type Sent } from '#lib/domain/sync/send.ts';
import {
	changeKey,
	changes,
	snapshot,
	writable,
	type Change,
	type Snapshot
} from '#lib/domain/sync/sync.ts';
import type { Workspace } from '#lib/domain/workspace.ts';

/** Followed by the account id, so that nobody is sent another account's changes. */
const OUTBOX = 'ironlog:outbox:';
/** How long to wait before sending again what did not get through. */
const RETRY_MS = 5000;

export type Host = {
	accountId(): string | undefined;
	/** True when the log lives in the database and is on screen. */
	open(): boolean;
	workspace(): Workspace;
	/** Says what is wrong with saving, or with '' that nothing is. */
	report(error: string): void;
	/** Some changes have reached the database. */
	written(): void;
	/** What the database holds has changed, so the copy on this device is behind. */
	keepCache(): void;
	/** Saves the log after it was changed here. */
	save(): void;
};

export class Sync {
	/** How far the changes being sent have got. */
	saving = $state.raw<{ done: number; total: number } | null>(null);
	/** Changes the database will not take. They stay queued until discarded. */
	refused = $state.raw<Change[]>([]);
	/** Changes held back because the same thing was edited elsewhere. */
	conflicts = $state.raw<Conflict[]>([]);

	/** What queued changes were made from, where that is no longer what `saved` holds. */
	private bases = new Map<string, string | null | undefined>();
	/** Changes sent without getting an answer. */
	private attempted = new Map<string, Change>();
	/** What the database holds, as far as this tab knows. */
	private known: Snapshot = new Map();
	private round: Promise<void> | undefined;
	private retry: ReturnType<typeof setTimeout> | undefined;
	private count = 0;
	/** What this tab has put in the queue on this device. */
	private kept: Outbox = new Map();
	/** False when the device would not store the queue. */
	private stored = true;

	private host: Host;
	constructor(host: Host) {
		this.host = host;
	}

	/** What the database holds, as far as this tab knows. */
	get saved(): Snapshot {
		return this.known;
	}

	/** Counts changes sent, so a read that overlapped a write can be thrown away. */
	get sent() {
		return this.count;
	}

	/** True while changes are being sent. */
	get sending() {
		return !!this.round;
	}

	/** What the database does not have yet. */
	pending() {
		if (!this.host.open()) return [];
		const { role, athletes } = this.host.workspace();
		return changes(this.known, snapshot(athletes))
			.filter((c) => writable(role, c))
			.map((change) => {
				const key = changeKey(change);
				const base = this.bases.has(key)
					? this.bases.get(key)
					: (this.known.get(key)?.value ?? null);
				return { ...change, base };
			});
	}

	/**
	 * Takes over a read, before it replaces what is on screen. What has not been sent yet, from this
	 * tab or from the queue on this device, goes on top of it.
	 */
	adopt(role: Workspace['role'], athletes: Workspace['athletes'], saved = snapshot(athletes)) {
		this.persist();
		const stored = this.readOutbox();
		const queued = new Map(stored);
		for (const change of this.pending()) queued.set(changeKey(change), change);
		const applied = applyChanges(
			athletes,
			[...queued.values()].filter((c) => writable(role, c))
		);
		// Only what is now in the logs may be taken out of the queue once it matches the database.
		this.kept = new Map(
			applied.flatMap((c) => (sameChange(stored.get(changeKey(c)), c) ? [[changeKey(c), c]] : []))
		);
		this.known = saved;
		// Serialising every log is only worth it when something may still be waiting to go.
		const unsent = new Set(
			queued.size || this.conflicts.length ? changes(saved, snapshot(athletes)).map(changeKey) : []
		);
		this.bases = new Map(
			[...queued].flatMap(([key, change]) => (unsent.has(key) ? [[key, change.base]] : []))
		);
		this.conflicts = this.conflicts.filter((c) => unsent.has(changeKey(c.change)));
	}

	private readOutbox(): Outbox {
		const account = this.host.accountId();
		if (!account) return new Map();
		try {
			return parseOutbox(localStorage.getItem(OUTBOX + account));
		} catch {
			return new Map();
		}
	}

	/**
	 * Writes what has not been sent to this device, so that closing the page does not lose it. It is
	 * synchronous, as a page being closed gets no time for anything else.
	 */
	persist() {
		const account = this.host.accountId();
		if (!this.host.open() || !account) return;
		const key = OUTBOX + account;
		try {
			const kept = new Map(this.kept);
			const next = updateOutbox(parseOutbox(localStorage.getItem(key)), kept, this.pending());
			if (next.size) localStorage.setItem(key, serializeOutbox(next));
			else localStorage.removeItem(key);
			this.kept = kept;
			this.stored = true;
		} catch {
			this.stored = false;
		}
	}

	/** Drops the queue kept on this device for an account that is gone. */
	forget(accountId: string) {
		localStorage.removeItem(OUTBOX + accountId);
	}

	/** Sends what is waiting. A change made while sending goes in the next round. */
	send(): Promise<void> {
		return (this.round ?? Promise.resolve()).then(() => this.flush());
	}

	/** Gives up on retrying, and waits for what is under way. */
	async stop() {
		clearTimeout(this.retry);
		await this.round?.catch(() => {});
	}

	/** Sends changes one at a time. One that fails does not hold back the others. */
	flush(): Promise<void> {
		this.round ??= (async () => {
			clearTimeout(this.retry);
			const before = this.count;
			const queued = this.pending();
			let done = 0;
			if (queued.length) this.saving = { done, total: queued.length };
			const counted: typeof send = async (...args) => {
				const written = await send(...args);
				if (written) this.saving = { done: ++done, total: queued.length };
				return written;
			};
			const { sent, refused, conflicts, waiting } = await sendAll(
				queued,
				{ read: readCurrent, send: counted },
				this.attempted
			);
			for (const done of sent) this.settle(done);
			this.conflicts = conflicts;
			this.persist();
			if (this.count !== before) this.host.written();
			await this.report(refused, waiting);
		})().finally(() => {
			this.round = undefined;
			this.saving = null;
		});
		return this.round;
	}

	/** Takes note that a change reached the database, with anything it was merged with. */
	private settle({ change, written }: Sent) {
		this.count++;
		const key = changeKey(change);
		this.bases.delete(key);
		if (written.removed) return void this.known.delete(key);
		this.known.set(key, written);
		if (written.value === change.value) return;
		// The other side's edit came in with ours, so show it. Anything typed here while the
		// request was away is folded in on top and goes in the next round.
		const { athletes } = this.host.workspace();
		const now = snapshot(athletes).get(key);
		if (!now) return;
		const value =
			now.value === change.value
				? written.value
				: combine({ ...change, value: now.value, base: change.value }, written.value)?.value;
		if (!value) return;
		applyChanges(athletes, [{ ...written, value }]);
		// Read back, so that a difference in key order does not look like another edit.
		if (now.value === change.value) {
			const applied = snapshot(athletes).get(key);
			if (applied) this.known.set(key, applied);
		}
	}

	private async report(refused: Change[], waiting: boolean) {
		// Without a session everything is refused, which signing in again puts right.
		if (refused.length && !(await supabase!.auth.getSession()).data.session) {
			this.refused = [];
			this.host.report('You are signed out. Reload the page and sign in to send your changes.');
			return;
		}
		this.refused = refused;
		if (waiting) {
			this.host.report(
				this.stored
					? 'Changes are not saved yet. They are kept on this device and will be tried again.'
					: 'Changes are not saved yet. Keep this page open; it will try again.'
			);
			this.retry = setTimeout(() => this.flush(), RETRY_MS);
		} else if (refused.length) {
			const what = refused.length === 1 ? '1 change' : `${refused.length} changes`;
			this.host.report(`The server refused ${what}. Discard to go back to the saved version.`);
		} else this.host.report('');
	}

	/** Puts what the database holds back in place of the changes it refused. */
	discardRefused() {
		const reverts = this.refused.map((change) => {
			const was = this.known.get(changeKey(change));
			return was ? { ...was, removed: false } : { ...change, removed: true };
		});
		applyChanges(this.host.workspace().athletes, reverts);
		this.refused = [];
		this.host.report('');
		this.host.save();
	}

	/**
	 * Settles a conflict. What only one side changed is kept either way; `prefer` decides the rest.
	 * A removal on either side cannot be combined, so then one version replaces the other.
	 */
	resolve({ change, theirs }: Conflict, prefer: 'mine' | 'theirs') {
		const key = changeKey(change);
		const { athletes } = this.host.workspace();
		const mine = snapshot(athletes).get(key);
		const combined = combine(
			{ ...change, value: mine?.value ?? change.value, removed: !mine },
			theirs,
			prefer
		);
		// What the database holds, as this tab would write it, becomes the version built on.
		const version = { ...change, value: theirs ?? change.value, removed: theirs === null };
		if (theirs !== null || prefer === 'theirs') applyChanges(athletes, [version]);
		const now = snapshot(athletes).get(key);
		if (theirs !== null && now) this.known.set(key, now);
		else this.known.delete(key);
		this.bases.delete(key);
		if (combined) {
			applyChanges(athletes, [{ ...change, value: combined.value, removed: false }]);
		} else if (prefer === 'mine') {
			const original = mine ? { ...mine, removed: false } : { ...change, removed: true };
			applyChanges(athletes, [original]);
			// Our removal of something they changed still has to be sent over their version.
			if (!mine && theirs !== null) this.bases.set(key, theirs);
		}
		this.conflicts = this.conflicts.filter((c) => changeKey(c.change) !== key);
		this.host.keepCache();
		this.host.save();
	}
}
