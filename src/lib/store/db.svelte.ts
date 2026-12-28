import { clearVideos, deleteVideos, saveVideo } from './videos';
import { removeFiles, retryRemovals } from './removals';
import { Uploads } from './uploads.svelte';
import {
	checkInvite,
	createOwnAthlete,
	forgetSignupInvite,
	has,
	joinCoach,
	noFunction,
	readAccount,
	readAthleteRows,
	readAthletes,
	readCurrent,
	send,
	signupInvite,
	type Account
} from './remote';
import { supabase } from './supabase';
import catalogData from '$lib/data/catalog/exercises.json';
import { exerciseLibrary } from '$lib/data/exercises';
import { createSampleWorkspace } from '$lib/data/seed';
import { plannedSessions, setArchived, weekLabel } from '$lib/domain/calc';
import { prescribe } from '$lib/domain/log';
import {
	applyChanges,
	parseOutbox,
	sameChange,
	serializeOutbox,
	updateOutbox,
	type Outbox
} from '$lib/domain/outbox';
import { parseCache, serializeCache } from '$lib/domain/cache';
import { inviteIn, isInvite } from '$lib/domain/invite';
import { combine, sendAll, type Conflict, type Sent } from '$lib/domain/send';
import { syncSeen } from '$lib/state/seen.svelte';
import { readCopy, removeCopy, writeCopy } from './offline';
import { today, weekStart, addDays } from '$lib/domain/date';
import {
	changeKey,
	changes,
	snapshot,
	writable,
	type Change,
	type Hidden,
	type Snapshot
} from '$lib/domain/sync';
import {
	commentSchema,
	type Athlete,
	type Day,
	type Db,
	type ExerciseDef,
	type Program,
	type Session,
	type Unit
} from '$lib/domain/types';
import { holderOf, videoPrefix, type Target } from '$lib/domain/uploads';
import {
	emptyLog,
	parseWorkspace,
	startingSettings,
	type Role,
	type Workspace
} from '$lib/domain/workspace';

const KEY = 'ironlog:db';
const ACTIVE = 'ironlog:athlete';
/** An invite link not yet answered, so that a reload or a bad connection does not lose it. */
const INVITE = 'ironlog:invite';
/** Followed by the account id, so that nobody is sent another account's changes. */
const OUTBOX = 'ironlog:outbox:';
/** How long the copy on this device is shown before saying that the database is not answering. */
const SLOW_MS = 3000;
/** How soon after a read another one is skipped, as changing pages asks for one each time. */
const FRESH_MS = 30_000;

// Ships with the app and is never written to storage; only your own exercises are.
const catalog = catalogData as ExerciseDef[];

export const uid = () => crypto.randomUUID();

/** What stands between a visitor and the app. `open` means the app is shown. */
export type Gate = 'loading' | 'sign-in' | 'new-password' | 'set-up' | 'no-athletes' | 'open';

/** An invite link waiting for the athlete to say yes or no. */
export type Invitation = { token: string; coach: string; signup: boolean };

type Entry = Workspace['athletes'][number];

/** An athlete's rows, worked out again only after something in their log has changed. */
class Tracked {
	#entry: Entry;
	cells: Snapshot = $derived.by(() => snapshot([this.#entry]));

	constructor(entry: Entry) {
		this.#entry = entry;
	}
}

/**
 * Components only talk to this class. With a Supabase project configured the log lives there;
 * without one it is the local prototype in this browser.
 */
class Store {
	workspace = $state<Workspace>(undefined as unknown as Workspace);
	gate = $state<Gate>('loading');
	error = $state('');
	/** True when signed in to Supabase rather than running locally. */
	readonly remote = !!supabase;
	account = $state.raw<Account | null>(null);
	/** Uploads that are not queued, so closing the page would lose them. */
	uploading = $state(0);
	/** How far the changes being sent have got. */
	saving = $state.raw<{ done: number; total: number } | null>(null);
	/** Videos waiting to reach storage. */
	readonly uploads = new Uploads({
		accountId: () => this.account?.id,
		log: (athleteId) => this.workspace?.athletes.find((a) => a.id === athleteId)?.log,
		save: () => this.save()
	});
	/** True while showing the copy on this device because the database cannot be reached. */
	offline = $state(false);
	/** True while what is shown is the copy on this device, not yet read from the database. */
	private stale = false;
	private loading = false;
	/** When the database was last read. */
	private readAt = -Infinity;
	/** False when the database has not had migration 0003, so there is nowhere to put comments. */
	canComment = $state(true);
	/** Athletes left out of the last read because their saved profile is invalid. */
	unreadable = $state.raw<string[]>([]);
	/** Saved rows left out of the logs because they are invalid. */
	hidden = $state.raw<Hidden[]>([]);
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
	/** Changes the database will not take. They stay queued until discarded. */
	refused = $state.raw<Change[]>([]);

	/** Changes held back because the same thing was edited elsewhere. */
	conflicts = $state.raw<Conflict[]>([]);

	/** What queued changes were made from, where that is no longer what `saved` holds. */
	private bases = new Map<string, string | null | undefined>();
	/** Changes sent without getting an answer. */
	private attempted = new Map<string, Change>();

	/** What the database holds, as far as this tab knows. */
	private saved: Snapshot = new Map();
	private sending: Promise<void> | undefined;
	private retry: ReturnType<typeof setTimeout> | undefined;
	/** Counts changes sent, so a read that overlapped a write can be thrown away. */
	private sent = 0;
	private refreshing = false;
	/**
	 * One per athlete, keyed by the object so that it goes when the object does. Signed in, every
	 * athlete in the workspace gets theirs in `adopt`, outside any effect: an effect does not follow
	 * a derived that it made itself.
	 */
	private tracked = new WeakMap<Entry, Tracked>();
	/** How often a read has been taken over, after which what is queued is tried again. */
	private adopted = $state(0);
	/** What this tab has put in the queue on this device. */
	private kept: Outbox = new Map();
	/** False when the device would not store the queue. */
	private stored = true;

	get ready() {
		return this.gate === 'open';
	}

	private active = $derived.by(() =>
		this.workspace?.athletes.find((a) => a.id === this.workspace.activeId)
	);

	/** The selected athlete's log. Pages read and write only this one. */
	get db(): Db {
		return this.active?.log as Db;
	}

	set db(log: Db) {
		if (this.active) this.active.log = log;
	}

	/**
	 * These checks only shape the UI: whoever controls the browser can get around them.
	 * The row level security in supabase/migrations is what enforces them.
	 */
	get isCoach() {
		return this.workspace?.role === 'coach';
	}

	load() {
		if (this.remote) return void this.loadRemote();
		try {
			const raw = localStorage.getItem(KEY);
			this.workspace = raw ? parseWorkspace(JSON.parse(raw), uid) : createSampleWorkspace(today());
			this.gate = 'open';
		} catch {
			this.error = 'The saved training log could not be read.';
		}
	}

	/** Reads everything again, after first sending what has not been sent. */
	async loadRemote() {
		this.loading = true;
		this.takeInvite();
		let slow: ReturnType<typeof setTimeout> | undefined;
		try {
			// The copy on this device opens the app at once; the database catches it up below.
			if (!this.ready && !new URLSearchParams(location.search).has('reset')) {
				await this.loadCache();
			}
			if (this.stale) slow = setTimeout(() => (this.offline = this.stale), SLOW_MS);
			await this.flush();
			this.persist();
			// Taken before anything is asked, so that a write overlapping the read is noticed.
			const sent = this.sent;
			// Asked alongside the account, to save a round trip. A failure surfaces where it is used.
			const athleteRows = readAthleteRows();
			athleteRows.catch(() => {});
			const account = await readAccount();
			// Someone else signed in from another tab: nothing here may carry over to them.
			if (account && this.account && account.id !== this.account.id) {
				// Or the reload would open with their copy again.
				await removeCopy();
				return void location.assign('/');
			}
			this.account = account;
			if (!account) {
				this.stale = this.offline = false;
				void removeCopy();
				return void (this.gate = 'sign-in');
			}
			if (new URLSearchParams(location.search).has('reset')) {
				return void (this.gate = 'new-password');
			}
			await this.offerInvite(account, async () =>
				(await athleteRows).some((row) => row.profile_id === account.id)
			);
			const { athletes, unreadable, hidden } = await readAthletes(account, athleteRows);
			this.canComment = has.comments;
			// The copy is already on screen: like `refresh`, this gives way to whatever is being done.
			// The next `refresh` reads again.
			if (this.stale && (sent !== this.sent || this.busy())) {
				this.offline = false;
				return void this.syncSeen();
			}
			this.stale = this.offline = false;
			this.unreadable = unreadable;
			this.hidden = hidden;
			this.error = '';
			if (!athletes.length) {
				// The copy may still hold them, and would open the app with them next time.
				void removeCopy();
				// An athlete has a row already, so setting up a profile again would fail.
				if (unreadable.length && account.role === 'athlete') {
					this.gate = 'loading';
					this.error = 'Your saved profile is invalid, so your log could not be loaded.';
					return;
				}
				this.gate = account.role === 'coach' ? 'no-athletes' : 'set-up';
				return;
			}
			const chosen = this.workspace?.activeId ?? localStorage.getItem(ACTIVE);
			this.readAt = Date.now();
			this.adopt(account.role, chosen, athletes);
			this.gate = 'open';
			void this.syncSeen();
			void this.sendVideos();
		} catch (error) {
			// A code means the database answered; without one it was not reached.
			if (!(error as { code?: string }).code) {
				if (this.stale) this.offline = true;
				if (this.ready ? this.offline : await this.loadCache()) return;
			}
			this.error = 'Your training log could not be loaded. Check your connection.';
		} finally {
			clearTimeout(slow);
			this.loading = false;
		}
	}

	private takeInvite() {
		const opened = inviteIn(location.search);
		if (opened && !this.used.has(opened)) localStorage.setItem(INVITE, opened);
		this.invite = localStorage.getItem(INVITE);
	}

	/**
	 * Asks an athlete about the coach whose invite link they opened. It waits until they have set
	 * up their profile, a failure never keeps them out of their log, and `refresh` tries again.
	 */
	private async offerInvite(account: Account, hasProfile: () => Promise<boolean>) {
		if (account.role === 'coach') {
			if (!this.invite) return;
			this.settleInvite(this.invite, false);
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
				this.settleInvite(token, token === signup);
				this.notice = found
					? `You are already connected to ${found.coach}.`
					: 'That invite link does not work. Ask your coach for a new one.';
			}
		} catch (error) {
			this.reportInvite(error);
		}
	}

	private settleInvite(token: string, signup: boolean) {
		this.used.add(token);
		if (token === this.invite) {
			this.invite = null;
			localStorage.removeItem(INVITE);
		}
		// Not forgetting it only means being asked again.
		if (signup) void forgetSignupInvite().catch(() => {});
	}

	private reportInvite(error: unknown) {
		if (noFunction(error)) {
			this.noInvites = true;
			this.notice = 'Invite links are not set up here yet. Tell your coach.';
		} else if ((error as { code?: string }).code) {
			this.notice = 'You could not be connected to your coach. Try again later.';
		} else {
			this.notice = 'Could not connect to your coach. Check your connection; it is tried again.';
		}
	}

	async acceptInvite() {
		const invitation = this.invitation;
		if (!invitation) return;
		try {
			const coach = await joinCoach(invitation.token);
			this.settleInvite(invitation.token, invitation.signup);
			this.invitation = null;
			if (coach) this.joined++;
			this.notice = coach
				? `You are connected to ${coach}, who can now see your training log and videos. You can disconnect on your profile.`
				: 'That invite link does not work. Ask your coach for a new one.';
		} catch (error) {
			// The question stays, to be answered again.
			this.reportInvite(error);
		}
	}

	declineInvite() {
		if (!this.invitation) return;
		this.settleInvite(this.invitation.token, this.invitation.signup);
		this.invitation = null;
		this.notice = '';
	}

	private async loadCache() {
		const cached = parseCache(await readCopy(), exerciseLibrary);
		if (!cached) return false;
		// The database may have answered while the copy was being read.
		if (this.gate !== 'loading') return this.ready;
		this.account = cached.account;
		this.stale = true;
		this.offline = !navigator.onLine;
		this.hidden = cached.hidden;
		this.error = '';
		const chosen = this.workspace?.activeId ?? localStorage.getItem(ACTIVE);
		this.adopt(cached.account.role, chosen, cached.athletes);
		this.gate = 'open';
		void this.sendVideos();
		return true;
	}

	/** Keeps what the database is known to hold, never edits it has not taken. */
	private keepCache() {
		if (this.account) void writeCopy(serializeCache(this.account, this.saved, this.hidden));
	}

	private track(entry: Entry) {
		let tracked = this.tracked.get(entry);
		if (!tracked) this.tracked.set(entry, (tracked = new Tracked(entry)));
		return tracked;
	}

	private cellsOf(entry: Entry) {
		return this.track(entry).cells;
	}

	/** The rows of these logs, as `snapshot` gives them. */
	private cells(athletes: Workspace['athletes'] = this.workspace.athletes): Snapshot {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a value, never changed once returned
		const all: Snapshot = new Map();
		for (const athlete of athletes) {
			for (const [key, cell] of this.cellsOf(athlete)) all.set(key, cell);
		}
		return all;
	}

	/** One row as it is here now. */
	private cell(athleteId: string, key: string) {
		const athlete = this.workspace.athletes.find((a) => a.id === athleteId);
		return athlete && this.cellsOf(athlete).get(key);
	}

	/**
	 * What has to be saved when it changes. In an effect this follows every log. Signed in, only
	 * the athlete that was edited is gone through again, not all of them.
	 */
	watch(): string | undefined {
		if (!this.remote) return JSON.stringify(this.workspace);
		void this.adopted;
		for (const athlete of this.workspace.athletes) void this.cellsOf(athlete);
	}

	/**
	 * Takes over a read, staying on the chosen athlete while they are still in it. What has not been
	 * sent yet, from this tab or from the queue on this device, goes on top.
	 */
	private adopt(
		role: Workspace['role'],
		chosen: string | null,
		athletes: Workspace['athletes'],
		saved = this.cells(athletes)
	) {
		this.persist();
		const stored = this.readOutbox();
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- read once, never rendered
		const queued = new Map(stored);
		for (const change of this.pending()) queued.set(changeKey(change), change);
		const mine = [...queued.values()].filter((c) => writable(role, c, this.account?.id));
		const entries = this.merged(role, athletes, mine);
		// What an athlete's log already holds is left alone, so that its objects stay as they are.
		const held: Change[] = [];
		const missing: Change[] = [];
		for (const change of mine) {
			const entry = entries.find((a) => a.id === change.athleteId);
			const value = entry && this.cellsOf(entry).get(changeKey(change))?.value;
			const there = entry && (change.removed ? value === undefined : value === change.value);
			(there ? held : missing).push(change);
		}
		// Changes are applied to a copy of a log as read, as the read may hand it out again.
		const changing = new Set(missing.map((c) => c.athleteId));
		const current = new Set<Entry>(this.workspace?.athletes);
		const ready = entries.map((entry) =>
			changing.has(entry.id) && !current.has(entry) ? structuredClone(entry) : entry
		);
		const applied = [...held, ...applyChanges(ready, missing)];
		// Only what is now in the logs may be taken out of the queue once it matches the database.
		this.kept = new Map(
			applied.flatMap((c) => (sameChange(stored.get(changeKey(c)), c) ? [[changeKey(c), c]] : []))
		);
		const activeId = ready.some((a) => a.id === chosen) ? chosen! : ready[0].id;
		const now = this.workspace;
		if (
			now?.role !== role ||
			now.athletes.length !== ready.length ||
			ready.some((a, i) => a !== now.athletes[i])
		) {
			this.workspace = { version: 2, role, activeId, athletes: ready };
		} else if (now.activeId !== activeId) now.activeId = activeId;
		for (const athlete of this.workspace.athletes) this.track(athlete);
		this.saved = saved;
		// Going through every log is only worth it when something may still be waiting to go.
		const unsent = new Set(
			queued.size || this.conflicts.length ? changes(saved, this.cells()).map(changeKey) : []
		);
		this.bases = new Map(
			[...queued].flatMap(([key, change]) => (unsent.has(key) ? [[key, change.base]] : []))
		);
		this.conflicts = this.conflicts.filter((c) => unsent.has(changeKey(c.change)));
		this.adopted++;
		this.keepCache();
	}

	/**
	 * The logs to show after a read. An athlete for whom the database holds what it did before
	 * keeps the log that is here, so that nothing about them is worked out or drawn again.
	 */
	private merged(
		role: Workspace['role'],
		athletes: Workspace['athletes'],
		queued: Change[]
	): Workspace['athletes'] {
		const current = new Map(this.workspace?.athletes.map((a) => [a.id, a]));
		if (!current.size) return athletes;
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- read once, never rendered
		const before = new Map<string, Snapshot>();
		for (const [key, cell] of this.saved) {
			let rows = before.get(cell.athleteId);
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- as above
			if (!rows) before.set(cell.athleteId, (rows = new Map()));
			rows.set(key, cell);
		}
		const waiting = new Set(queued.map(changeKey));
		return athletes.map((next) => {
			const here = current.get(next.id);
			const was = before.get(next.id);
			if (!here || !was || changes(was, this.cellsOf(next)).length) return next;
			// Anything else that differs here is not ours to send, so the read puts it right.
			const own = changes(was, this.cellsOf(here)).every(
				(c) => waiting.has(changeKey(c)) && writable(role, c, this.account?.id)
			);
			return own ? here : next;
		});
	}

	/** A form or dialog holds on to the objects a new read would replace. */
	private busy() {
		return (
			!!document.querySelector('dialog[open], input:focus, textarea:focus') ||
			!!this.sending ||
			this.uploading > 0
		);
	}

	/**
	 * Picks up what the other side has logged or written since the last read. It gives way to
	 * anything being edited here, and the next call tries again.
	 */
	async refresh({ force = false } = {}) {
		if (!this.remote || !this.ready || !this.account || this.refreshing || this.loading) return;
		if (!force && !this.stale && !this.offline && Date.now() - this.readAt < FRESH_MS) return;
		if (this.busy()) return;
		this.refreshing = true;
		try {
			const sent = this.sent;
			const { athletes, unreadable, hidden } = await readAthletes(this.account);
			if (sent !== this.sent || this.busy()) return;
			void this.syncSeen();
			this.stale = this.offline = false;
			this.readAt = Date.now();
			// Only someone with a profile has a log to be reading.
			await this.offerInvite(this.account, async () => athletes.length > 0);
			if (sent !== this.sent || this.busy()) return;
			this.unreadable = unreadable;
			const warningChanged = JSON.stringify(hidden) !== JSON.stringify(this.hidden);
			this.hidden = hidden;
			// Losing the last athlete changes which screen is shown.
			if (!athletes.length) return void (await this.loadRemote());
			const fresh = this.cells(athletes);
			void this.sendVideos();
			if (!this.pending().length) this.error = '';
			// A new invalid row changes nothing shown, but the copy has to carry its warning.
			if (!changes(this.saved, fresh).length) return void (warningChanged && this.keepCache());
			this.adopt(this.workspace.role, this.workspace.activeId, athletes, fresh);
		} catch {
			// What is on screen stays usable; the next call tries again.
		} finally {
			this.refreshing = false;
		}
	}

	/** Deletes video files. With an account, one that cannot go now is tried again later. */
	async removeVideos(athleteId: string, ids: string[]) {
		if (this.remote && this.account) return removeFiles(this.account.id, athleteId, ids);
		await deleteVideos(athleteId, ids).catch(() => {});
	}

	private async sendVideos() {
		if (this.account) await retryRemovals(this.account.id);
		await this.uploads.load();
		await this.uploads.run();
	}

	/**
	 * Adds a video to a set, record or exercise of an athlete. With an account it is queued, and
	 * appears on the item once the file has arrived.
	 */
	async addVideo(
		athleteId: string,
		target: Target,
		file: Blob & { name?: string },
		{
			name = file.name ?? 'video',
			onprogress = (() => {}) as (fraction: number) => void,
			/** An imported video keeps its id, so that its comments still belong to it. */
			id = uid() as string
		} = {}
	) {
		const prefix = videoPrefix(target);
		const video = {
			id: id.startsWith(prefix) ? id : prefix + id,
			name,
			size: file.size,
			addedAt: Date.now()
		};
		if (this.remote) {
			try {
				return await this.uploads.add(athleteId, target, video, file);
			} catch {
				// No room to keep it for later, so it goes now or not at all.
			}
		}
		this.uploading++;
		try {
			await saveVideo(athleteId, video.id, file, onprogress);
			const log = this.workspace.athletes.find((a) => a.id === athleteId)?.log;
			const holder = log && holderOf(log, target);
			if (holder) holder.video = video;
		} finally {
			this.uploading--;
		}
	}

	private syncSeen() {
		return syncSeen(new Set(this.workspace.athletes.map((a) => a.id)));
	}

	async createProfile(athlete: Athlete, unit: Unit) {
		await createOwnAthlete(athlete, unit);
		await this.loadRemote();
	}

	async signOut() {
		await this.flush();
		if (this.unsaved) return;
		if (this.uploads.list.length) {
			this.error = 'Videos are still waiting to upload. Let them finish, or discard them, first.';
			return;
		}
		await removeCopy();
		// Not for whoever signs in here next.
		localStorage.removeItem(INVITE);
		const result = await supabase?.auth.signOut();
		// Without a connection the server cannot be told, but this device still has to be signed out.
		if (result?.error) await supabase?.auth.signOut({ scope: 'local' });
		// Starting over is the surest way to leave nothing of this account in memory.
		location.assign('/');
	}

	private pending() {
		if (!this.remote || !this.ready) return [];
		const role = this.workspace.role;
		return changes(this.saved, this.cells())
			.filter((c) => writable(role, c, this.account?.id))
			.map((change) => {
				const key = changeKey(change);
				const base = this.bases.has(key)
					? this.bases.get(key)
					: (this.saved.get(key)?.value ?? null);
				return { ...change, base };
			});
	}

	get unsaved() {
		return this.pending().length > 0 || this.uploading > 0;
	}

	private readOutbox(): Outbox {
		if (!this.account) return new Map();
		try {
			return parseOutbox(localStorage.getItem(OUTBOX + this.account.id));
		} catch {
			return new Map();
		}
	}

	/**
	 * Writes what has not been sent to this device, so that closing the page does not lose it. It is
	 * synchronous, as a page being closed gets no time for anything else.
	 */
	persist() {
		if (!this.remote || !this.ready || !this.account) return;
		const key = OUTBOX + this.account.id;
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

	/** Sends changes one at a time. One that fails does not hold back the others. */
	private flush(): Promise<void> {
		this.sending ??= (async () => {
			clearTimeout(this.retry);
			const before = this.sent;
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
			if (this.sent !== before) {
				this.offline = false;
				this.keepCache();
			}
			await this.report(refused, waiting);
		})().finally(() => {
			this.sending = undefined;
			this.saving = null;
		});
		return this.sending;
	}

	/** Takes note that a change reached the database, with anything it was merged with. */
	private settle({ change, written }: Sent) {
		this.sent++;
		const key = changeKey(change);
		this.bases.delete(key);
		if (written.removed) return void this.saved.delete(key);
		this.saved.set(key, written);
		if (written.value === change.value) return;
		// The other side's edit came in with ours, so show it. Anything typed here while the
		// request was away is folded in on top and goes in the next round.
		const now = this.cell(written.athleteId, key);
		if (!now) return;
		const value =
			now.value === change.value
				? written.value
				: combine({ ...change, value: now.value, base: change.value }, written.value)?.value;
		if (!value) return;
		applyChanges(this.workspace.athletes, [{ ...written, value }]);
		// Read back, so that a difference in key order does not look like another edit.
		if (now.value === change.value) {
			const applied = this.cell(written.athleteId, key);
			if (applied) this.saved.set(key, applied);
		}
	}

	private async report(refused: Change[], waiting: boolean) {
		// Without a session everything is refused, which signing in again puts right.
		if (refused.length && !(await supabase!.auth.getSession()).data.session) {
			this.refused = [];
			this.error = 'You are signed out. Reload the page and sign in to send your changes.';
			return;
		}
		this.refused = refused;
		if (waiting) {
			this.error = this.stored
				? 'Changes are not saved yet. They are kept on this device and will be tried again.'
				: 'Changes are not saved yet. Keep this page open; it will try again.';
			this.retry = setTimeout(() => this.flush(), 5000);
		} else if (refused.length) {
			const what = refused.length === 1 ? '1 change' : `${refused.length} changes`;
			this.error = `The server refused ${what}. Discard to go back to the saved version.`;
		} else this.error = '';
	}

	/** Puts what the database holds back in place of the changes it refused. */
	discardRefused() {
		const reverts = this.refused.map((change) => {
			const was = this.saved.get(changeKey(change));
			return was ? { ...was, removed: false } : { ...change, removed: true };
		});
		applyChanges(this.workspace.athletes, reverts);
		this.refused = [];
		this.error = '';
		this.save();
	}

	private dismiss(key: string) {
		this.conflicts = this.conflicts.filter((c) => changeKey(c.change) !== key);
	}

	/**
	 * Settles a conflict. What only one side changed is kept either way; `prefer` decides the rest.
	 * A removal on either side cannot be combined, so then one version replaces the other.
	 */
	private resolve({ change, theirs }: Conflict, prefer: 'mine' | 'theirs') {
		const key = changeKey(change);
		const mine = this.cell(change.athleteId, key);
		const combined = combine(
			{ ...change, value: mine?.value ?? change.value, removed: !mine },
			theirs,
			prefer
		);
		// What the database holds, as this tab would write it, becomes the version built on.
		const version = { ...change, value: theirs ?? change.value, removed: theirs === null };
		if (theirs !== null || prefer === 'theirs') applyChanges(this.workspace.athletes, [version]);
		const now = this.cell(change.athleteId, key);
		if (theirs !== null && now) this.saved.set(key, now);
		else this.saved.delete(key);
		this.bases.delete(key);
		if (combined) {
			applyChanges(this.workspace.athletes, [{ ...change, value: combined.value, removed: false }]);
		} else if (prefer === 'mine') {
			const original = mine ? { ...mine, removed: false } : { ...change, removed: true };
			applyChanges(this.workspace.athletes, [original]);
			// Our removal of something they changed still has to be sent over their version.
			if (!mine && theirs !== null) this.bases.set(key, theirs);
		}
		this.conflicts = this.conflicts.filter((c) => changeKey(c.change) !== key);
		this.keepCache();
		this.save();
	}

	keepMine(conflict: Conflict) {
		this.resolve(conflict, 'mine');
	}

	useTheirs(conflict: Conflict) {
		this.resolve(conflict, 'theirs');
	}

	/** How many changes the database does not have yet. */
	get unsentCount() {
		return this.pending().length;
	}

	/** Signed in, the promise settles once an attempt to send has finished. */
	save(data?: string): Promise<void> | void {
		if (!this.ready) return;
		if (this.remote) {
			this.persist();
			// A change made while sending goes in the next round.
			return (this.sending ?? Promise.resolve()).then(() => this.flush());
		}
		try {
			localStorage.setItem(KEY, data ?? JSON.stringify(this.workspace));
			this.error = '';
		} catch {
			this.error = 'Changes are not being saved: browser storage is full or blocked.';
		}
	}

	reset() {
		if (this.remote) return;
		clearVideos().catch(() => {});
		this.workspace = createSampleWorkspace(today());
		this.gate = 'open';
		this.error = '';
		this.save();
	}

	viewAs(role: Role) {
		this.workspace.role = role;
	}

	select(athleteId: string) {
		this.workspace.activeId = athleteId;
		localStorage.setItem(ACTIVE, athleteId);
		void this.refresh();
	}

	setVelocityTracking(athleteId: string, on: boolean) {
		this.assertCoach();
		const athlete = this.workspace.athletes.find((a) => a.id === athleteId);
		if (athlete) athlete.log.velocityTracking = on;
	}

	addAthlete(athlete: Athlete, unit: Unit) {
		// Athletes with an account add themselves, through their coach's invite link.
		if (!this.isCoach || this.remote) return;
		const id = uid();
		const log = emptyLog(athlete, exerciseLibrary);
		log.settings = startingSettings(unit);
		this.workspace.athletes.push({ id, log });
		this.select(id);
	}

	/** Built-in and custom exercises first, then the imported catalogue. */
	exercises = $derived.by(() => (this.db ? [...this.db.exercises, ...catalog] : []));
	private byId = $derived(new Map(this.exercises.map((e) => [e.id, e])));

	exercise(id: string) {
		return this.byId.get(id);
	}

	exerciseName(id: string) {
		return this.byId.get(id)?.name ?? 'Unknown exercise';
	}

	/** The log the app kept in this browser before it had an account, as stored. */
	localLog() {
		try {
			return localStorage.getItem(KEY);
		} catch {
			return null;
		}
	}

	/** Removes the files of videos, and what was said about them. */
	forgetComments(videoIds: string[]) {
		const gone = new Set(videoIds);
		if (!this.db.comments.some((c) => gone.has(c.videoId))) return;
		this.db.comments = this.db.comments.filter((c) => !gone.has(c.videoId));
	}

	addComment(videoId: string, text: string) {
		const comment = commentSchema.parse({
			id: uid(),
			videoId,
			author: this.isCoach ? 'coach' : 'athlete',
			authorId: this.account?.id,
			text,
			createdAt: Date.now()
		});
		this.db.comments.push(comment);
	}

	removeComment(id: string) {
		this.db.comments = this.db.comments.filter((c) => c.id !== id);
	}

	findDay(dayId: string) {
		for (const program of this.db.programs) {
			for (const block of program.blocks) {
				for (const [w, week] of block.weeks.entries()) {
					const day = week.days.find((d) => d.id === dayId);
					if (day) return { program, block, week: w, day };
				}
			}
		}
	}

	/** Returns the existing session for a day, or starts one. */
	startSession(dayId: string): string {
		const existing = this.db.sessions.find((s) => s.dayId === dayId);
		if (existing) return existing.id;
		if (this.isCoach) throw new Error('Only the athlete logs a workout');
		const found = this.findDay(dayId);
		if (!found) throw new Error(`Unknown training day ${dayId}`);
		const session: Session = {
			id: uid(),
			dayId,
			name: found.day.name,
			week: weekLabel(found.block, found.week),
			date: today(),
			status: 'in_progress',
			startedAt: Date.now(),
			durationMin: 0,
			notes: '',
			exercises: prescribe(found.day, this.exercises, this.db.athlete, this.db.settings)
		};
		this.db.sessions.push(session);
		return session.id;
	}

	/** The next unlogged planned day from today on. */
	next = $derived.by(() => this.upcoming(1)[0]);

	upcoming(count: number) {
		if (!this.db) return [];
		const logged = new Set(
			this.db.sessions.filter((s) => s.status !== 'in_progress').map((s) => s.dayId)
		);
		const from = today();
		return plannedSessions(this.db)
			.filter((p) => p.date >= from && !logged.has(p.dayId))
			.slice(0, count);
	}

	createProgram(name: string, description: string, startDate: string, weeks: number): string {
		this.assertCoach();
		const id = uid();
		this.db.programs.push({
			id,
			name,
			description,
			startDate,
			archived: false,
			blocks: [this.newBlock('Block 1', startDate, weeks)]
		});
		return id;
	}

	private assertCoach() {
		if (!this.isCoach) throw new Error('Only a coach changes programs');
	}

	newBlock(name: string, startDate: string, weeks: number) {
		return {
			id: uid(),
			name,
			startDate: weekStart(startDate),
			objective: '',
			status: 'planned' as const,
			weeks: Array.from({ length: weeks }, () => ({ id: uid(), days: [] as Day[] }))
		};
	}

	/** Deep copy with fresh ids, so logged sessions stay tied to the original. */
	cloneDay(day: Day): Day {
		const copy = $state.snapshot(day) as Day;
		copy.id = uid();
		for (const ex of copy.exercises) {
			ex.id = uid();
			for (const set of ex.sets) set.id = uid();
		}
		return copy;
	}

	duplicateProgram(program: Program) {
		this.assertCoach();
		const copy = $state.snapshot(program) as Program;
		copy.id = uid();
		copy.name = `${program.name} (copy)`;
		setArchived(copy, false, today());
		const start = weekStart(addDays(today(), 7));
		let cursor = start;
		copy.startDate = start;
		for (const block of copy.blocks) {
			block.id = uid();
			block.status = 'planned';
			block.startDate = cursor;
			cursor = addDays(cursor, block.weeks.length * 7);
			for (const week of block.weeks) {
				week.id = uid();
				week.days = week.days.map((d) => this.cloneDay(d));
			}
		}
		this.db.programs.unshift(copy);
		return copy.id;
	}
}

export const store = new Store();
