import { clearVideos, deleteAllVideos, deleteVideos, saveVideo } from './video/videos';
import { forgetRemovals, removeFiles, retryRemovals } from './video/removals';
import { Uploads } from './video/uploads.svelte';
import {
	createOwnAthlete,
	deleteOwnAccount,
	ownAthleteId,
	readAccount,
	readAthleteRows,
	readAthletes,
	readCoached,
	renameAccount,
	type Account
} from './supabase/remote';
import { supabase } from './supabase/supabase';
import { Invites } from './invites.svelte';
import { Sync } from './sync/sync.svelte';
import catalogData from '#lib/data/catalog/exercises.json';
import { exerciseLibrary } from '#lib/data/exercises.ts';
import { createSampleWorkspace } from '#lib/data/seed.ts';
import { plannedSessions, weekLabel } from '#lib/domain/training/calc.ts';
import { prescribe } from '#lib/domain/training/log.ts';
import {
	archiveBlock,
	copyBlock,
	freshDay,
	newBlock,
	nextStart,
	ownRow,
	removeBlock
} from '#lib/domain/training/program.ts';
import { parseCache, serializeCache } from '#lib/domain/sync/cache.ts';
import type { Conflict } from '#lib/domain/sync/send.ts';
import { syncSeen } from '#lib/state/seen.svelte.ts';
import { readCopy, removeCopy, writeCopy } from './sync/offline';
import { today } from '#lib/domain/date.ts';
import { changes, snapshot, type Hidden, type Snapshot } from '#lib/domain/sync/sync.ts';
import {
	commentSchema,
	type Athlete,
	type Day,
	type Db,
	type ExerciseDef,
	type Block,
	type Session,
	type Unit
} from '#lib/domain/types.ts';
import { holderOf, videoPrefix, type Target } from '#lib/domain/video/uploads.ts';
import {
	emptyLog,
	parseWorkspace,
	startingSettings,
	type Role,
	type Workspace
} from '#lib/domain/workspace.ts';

const KEY = 'ironlog:db';
const ACTIVE = 'ironlog:athlete';
/** How long the copy on this device is shown before saying that the database is not answering. */
const SLOW_MS = 3000;
/** How soon after a read another one is skipped, as changing pages asks for one each time. */
const FRESH_MS = 30_000;

// Ships with the app and is never written to storage; only your own exercises are.
const catalog = catalogData as ExerciseDef[];

export const uid = () => crypto.randomUUID();

/** What stands between a visitor and the app. `open` means the app is shown. */
export type Gate = 'loading' | 'sign-in' | 'new-password' | 'set-up' | 'no-athletes' | 'open';

export type { Invitation } from './invites.svelte';

/** How a refresh ended: `busy` gave way to something being done here, `failed` got no answer. */
export type Refreshed = 'read' | 'busy' | 'failed';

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
	/** Whether the database says you, an athlete, have a coach. Unset until it has answered. */
	private coached = $state<boolean>();
	/** Uploads that are not queued, so closing the page would lose them. */
	uploading = $state(0);
	/** Videos waiting to reach storage. */
	readonly uploads = new Uploads({
		accountId: () => this.account?.id,
		log: (athleteId) => this.workspace?.athletes.find((a) => a.id === athleteId)?.log,
		save: () => this.save()
	});
	/** What has yet to reach the database, and what it would not take. */
	private readonly sync = new Sync({
		accountId: () => this.account?.id,
		open: () => this.remote && this.ready,
		workspace: () => this.workspace,
		report: (error) => (this.error = error),
		written: () => {
			this.offline = false;
			this.keepCache();
		},
		keepCache: () => this.keepCache(),
		save: () => this.save()
	});
	/** Invite links, and what came of them. */
	private readonly invites = new Invites();
	/** True while showing the copy on this device because the database cannot be reached. */
	offline = $state(false);
	/** True while what is shown is the copy on this device, not yet read from the database. */
	private stale = false;
	/** The full read under way, if any. */
	private loading: Promise<Refreshed> | undefined;
	/** When the database was last read. */
	private readAt = -Infinity;
	private refreshing: Promise<Refreshed> | undefined;
	/** Athletes left out of the last read because their saved profile is invalid. */
	unreadable = $state.raw<string[]>([]);
	/** Saved rows left out of the logs because they are invalid. */
	hidden = $state.raw<Hidden[]>([]);
	get saving() {
		return this.sync.saving;
	}

	get refused() {
		return this.sync.refused;
	}

	get conflicts() {
		return this.sync.conflicts;
	}

	get invitation() {
		return this.invites.invitation;
	}

	get notice() {
		return this.invites.notice;
	}

	set notice(text) {
		this.invites.notice = text;
	}

	get joined() {
		return this.invites.joined;
	}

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

	/** Whether an athlete may add video. Shapes the UI, as `isCoach` does. */
	get canFilm() {
		return !this.remote || this.coached !== false;
	}

	/** Whether an athlete has a coach. Unset while unknown, and without accounts. */
	get connected() {
		return this.remote ? this.coached : undefined;
	}

	/** Without an answer the last one stands: an upload is checked by the database anyway. */
	async checkCoached() {
		if (this.account?.role !== 'athlete') return;
		try {
			this.coached = await readCoached();
		} catch {
			// Offline, or the next read will tell.
		}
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
	loadRemote(): Promise<Refreshed> {
		const read: Promise<Refreshed> = this.readEverything().finally(() => {
			// A later call may have taken its place.
			if (this.loading === read) this.loading = undefined;
		});
		return (this.loading = read);
	}

	private async readEverything(): Promise<Refreshed> {
		this.invites.take();
		let slow: ReturnType<typeof setTimeout> | undefined;
		try {
			// The copy on this device opens the app at once; the database catches it up below.
			if (!this.ready && !new URLSearchParams(location.search).has('reset')) {
				await this.loadCache();
			}
			if (this.stale) slow = setTimeout(() => (this.offline = this.stale), SLOW_MS);
			await this.sync.flush();
			this.persist();
			// Taken before anything is asked, so that a write overlapping the read is noticed.
			const sent = this.sync.sent;
			// Asked alongside the account, to save a round trip. A failure surfaces where it is used.
			const athleteRows = readAthleteRows();
			athleteRows.catch(() => {});
			const account = await readAccount();
			// Someone else signed in from another tab: nothing here may carry over to them.
			if (account && this.account && account.id !== this.account.id) {
				// Or the reload would open with their copy again.
				await removeCopy();
				location.assign('/');
				return 'read';
			}
			this.account = account;
			if (!account) {
				this.stale = this.offline = false;
				void removeCopy();
				this.gate = 'sign-in';
				return 'read';
			}
			if (new URLSearchParams(location.search).has('reset')) {
				this.gate = 'new-password';
				return 'read';
			}
			await this.invites.offer(account, async () =>
				(await athleteRows).some((row) => row.profile_id === account.id)
			);
			const { athletes, unreadable, hidden } = await readAthletes(account, athleteRows);
			// The copy is already on screen: like `refresh`, this gives way to whatever is being done.
			// The next `refresh` reads again.
			if (this.stale && (sent !== this.sync.sent || this.busy())) {
				this.offline = false;
				void this.syncSeen();
				return 'busy';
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
					return 'read';
				}
				this.gate = account.role === 'coach' ? 'no-athletes' : 'set-up';
				return 'read';
			}
			const chosen = this.workspace?.activeId ?? localStorage.getItem(ACTIVE);
			this.readAt = Date.now();
			this.adopt(account.role, chosen, athletes);
			this.gate = 'open';
			void this.syncSeen();
			void this.sendVideos();
			void this.checkCoached();
			return 'read';
		} catch (error) {
			// A code means the database answered; without one it was not reached.
			if (!(error as { code?: string }).code) {
				if (this.stale) this.offline = true;
				if (this.ready ? this.offline : await this.loadCache()) return 'failed';
			}
			this.error = 'Your training log could not be loaded. Check your connection.';
			return 'failed';
		} finally {
			clearTimeout(slow);
		}
	}

	/** Saves your own name. Throws when the database will not or cannot take it. */
	async rename(name: string) {
		await renameAccount(this.account!.id, name);
		this.account = { ...this.account!, name };
		this.keepCache();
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
		if (this.account) void writeCopy(serializeCache(this.account, this.sync.saved, this.hidden));
	}

	/** Takes over a read, staying on the chosen athlete while they are still in it. */
	private adopt(
		role: Workspace['role'],
		chosen: string | null,
		athletes: Workspace['athletes'],
		saved?: Snapshot
	) {
		this.sync.adopt(role, athletes, saved);
		const activeId = athletes.some((a) => a.id === chosen) ? chosen! : athletes[0].id;
		this.workspace = { version: 2, role, activeId, athletes };
		this.keepCache();
	}

	/** A form or dialog holds on to the objects a new read would replace. */
	private busy() {
		return (
			!!document.querySelector('dialog[open], input:focus, textarea:focus') ||
			this.sync.sending ||
			this.uploading > 0
		);
	}

	/**
	 * Picks up what the other side has logged or written since the last read. It gives way to
	 * anything being edited here, and the next call tries again. A call made while a read is under
	 * way gets the outcome of that one.
	 */
	async refresh({ force = false } = {}): Promise<Refreshed> {
		if (this.refreshing) return this.refreshing;
		if (!this.remote || !this.ready || !this.account) return 'busy';
		if (this.loading) return this.loading;
		if (!force && !this.stale && !this.offline && Date.now() - this.readAt < FRESH_MS) {
			return 'read';
		}
		if (this.busy()) return 'busy';
		this.refreshing = this.readAgain(this.account).finally(() => (this.refreshing = undefined));
		return this.refreshing;
	}

	private async readAgain(account: Account): Promise<Refreshed> {
		try {
			const sent = this.sync.sent;
			const { athletes, unreadable, hidden } = await readAthletes(account);
			if (sent !== this.sync.sent || this.busy()) return 'busy';
			void this.syncSeen();
			this.stale = this.offline = false;
			this.readAt = Date.now();
			// Only someone with a profile has a log to be reading.
			await this.invites.offer(account, async () => athletes.length > 0);
			if (sent !== this.sync.sent || this.busy()) return 'busy';
			this.unreadable = unreadable;
			const warningChanged = JSON.stringify(hidden) !== JSON.stringify(this.hidden);
			this.hidden = hidden;
			// Losing the last athlete changes which screen is shown.
			if (!athletes.length) return await this.loadRemote();
			const fresh = snapshot(athletes);
			void this.sendVideos();
			void this.checkCoached();
			if (!this.sync.pending().length) this.error = '';
			// A new invalid row changes nothing shown, but the copy has to carry its warning.
			if (changes(this.sync.saved, fresh).length) {
				this.adopt(this.workspace.role, this.workspace.activeId, athletes, fresh);
			} else if (warningChanged) this.keepCache();
			return 'read';
		} catch {
			// What is on screen stays usable; the next call tries again.
			return 'failed';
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
		await this.sync.flush();
		if (this.unsaved) return;
		if (this.uploads.list.length) {
			this.error = 'Videos are still waiting to upload. Let them finish, or discard them, first.';
			return;
		}
		await removeCopy();
		// Not for whoever signs in here next.
		this.invites.forget();
		const result = await supabase?.auth.signOut();
		// Without a connection the server cannot be told, but this device still has to be signed out.
		if (result?.error) await supabase?.auth.signOut({ scope: 'local' });
		// Starting over is the surest way to leave nothing of this account in memory.
		location.assign('/');
	}

	/**
	 * Removes your account with its rows and video files. Throws when it cannot, and then the
	 * account is still there.
	 */
	async deleteAccount() {
		const id = this.account!.id;
		const athleteId = await ownAthleteId(id);
		await this.uploads.load();
		const dropUploads = () => this.uploads.discardWhere(() => true);
		try {
			await deleteOwnAccount();
		} catch (error) {
			// Refused while there are videos. Any other failure leaves them alone.
			if ((error as { code?: string }).code !== '55000' || !athleteId) throw error;
			// Stopped first, so that nothing arrives after the folder is emptied.
			await dropUploads();
			await deleteAllVideos(athleteId);
			await deleteOwnAccount();
		}
		// It is gone, so from here on nothing may be written back.
		this.gate = 'loading';
		await this.sync.stop();
		await dropUploads().catch(() => {});
		forgetRemovals(id);
		this.sync.forget(id);
		this.invites.forget();
		for (const key of [ACTIVE, 'ironlog:seen', 'ironlog:rest']) localStorage.removeItem(key);
		await removeCopy();
		await supabase?.auth.signOut({ scope: 'local' });
		location.assign('/?deleted');
	}

	get unsaved() {
		return this.sync.pending().length > 0 || this.uploading > 0;
	}

	/**
	 * Writes what has not been sent to this device, so that closing the page does not lose it. It is
	 * synchronous, as a page being closed gets no time for anything else.
	 */
	persist() {
		this.sync.persist();
	}

	/** How many changes the database does not have yet. */
	get unsentCount() {
		return this.sync.pending().length;
	}

	discardRefused() {
		this.sync.discardRefused();
	}

	keepMine(conflict: Conflict) {
		this.sync.resolve(conflict, 'mine');
	}

	useTheirs(conflict: Conflict) {
		this.sync.resolve(conflict, 'theirs');
	}

	async acceptInvite() {
		await this.invites.accept();
		await this.checkCoached();
	}

	declineInvite() {
		this.invites.decline();
	}

	/** Signed in, the promise settles once an attempt to send has finished. */
	save(data = JSON.stringify(this.workspace)): Promise<void> | void {
		if (!this.ready) return;
		if (this.remote) {
			this.persist();
			return this.sync.send();
		}
		try {
			localStorage.setItem(KEY, data);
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

	createBlock(name: string, objective: string, startDate: string, weeks: number): string {
		this.assertCoach();
		const block = { ...newBlock(name, startDate, weeks), objective };
		this.db.programs.push(ownRow(block));
		return block.id;
	}

	private assertCoach() {
		if (!this.isCoach) throw new Error('Only a coach changes programs');
	}

	/** Deep copy with fresh ids, so logged sessions stay tied to the original. */
	cloneDay(day: Day): Day {
		return freshDay($state.snapshot(day) as Day);
	}

	duplicateBlock(block: Block): string {
		this.assertCoach();
		const start = nextStart(this.db.programs, today());
		const copy = copyBlock($state.snapshot(block) as Block, start);
		this.db.programs.push(ownRow(copy));
		return copy.id;
	}

	archiveBlock(blockId: string, archived: boolean) {
		this.assertCoach();
		archiveBlock(this.db.programs, blockId, archived, today());
	}

	removeBlock(blockId: string) {
		this.assertCoach();
		removeBlock(this.db.programs, blockId);
	}
}

export const store = new Store();
