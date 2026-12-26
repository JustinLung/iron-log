import { clearVideos } from './videos';
import { createOwnAthlete, readAccount, readAthletes, send, type Account } from './remote';
import { supabase } from './supabase';
import catalogData from '$lib/data/catalog/exercises.json';
import { exerciseLibrary } from '$lib/data/exercises';
import { createSampleWorkspace } from '$lib/data/seed';
import { plannedSessions, weekLabel } from '$lib/domain/calc';
import { prescribe } from '$lib/domain/log';
import { today, weekStart, addDays } from '$lib/domain/date';
import { changeKey, changes, snapshot, writable, type Snapshot } from '$lib/domain/sync';
import type { Athlete, Day, Db, ExerciseDef, Program, Session } from '$lib/domain/types';
import { emptyLog, parseWorkspace, type Role, type Workspace } from '$lib/domain/workspace';

const KEY = 'ironlog:db';
const ACTIVE = 'ironlog:athlete';

// Ships with the app and is never written to storage; only your own exercises are.
const catalog = catalogData as ExerciseDef[];

export const uid = () => crypto.randomUUID();

/** What stands between a visitor and the app. `open` means the app is shown. */
export type Gate = 'loading' | 'sign-in' | 'set-up' | 'no-athletes' | 'open';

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
	uploading = $state(0);

	/** What the database holds, as far as this tab knows. */
	private saved: Snapshot = new Map();
	private sending: Promise<void> | undefined;
	private retry: ReturnType<typeof setTimeout> | undefined;
	/** Counts changes sent, so a read that overlapped a write can be thrown away. */
	private sent = 0;
	private refreshing = false;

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
		try {
			await this.flush();
			if (this.unsaved) return;
			const account = await readAccount();
			this.account = account;
			if (!account) return void (this.gate = 'sign-in');
			const athletes = await readAthletes(account);
			this.error = '';
			if (!athletes.length) {
				this.gate = account.role === 'coach' ? 'no-athletes' : 'set-up';
				return;
			}
			const chosen = this.workspace?.activeId ?? localStorage.getItem(ACTIVE);
			this.adopt(account.role, chosen, athletes);
			this.gate = 'open';
		} catch {
			this.error = 'Your training log could not be loaded. Check your connection.';
		}
	}

	/** Takes over a read, staying on the chosen athlete while they are still in it. */
	private adopt(
		role: Workspace['role'],
		chosen: string | null,
		athletes: Workspace['athletes'],
		saved = snapshot(athletes)
	) {
		const activeId = athletes.some((a) => a.id === chosen) ? chosen! : athletes[0].id;
		this.workspace = { version: 2, role, activeId, athletes };
		this.saved = saved;
	}

	/**
	 * Picks up what the other side has logged or written since the last read. It gives way to
	 * anything being edited here, and the next call tries again.
	 */
	async refresh() {
		if (!this.remote || !this.ready || !this.account || this.refreshing) return;
		// A form or dialog holds on to the objects a new read would replace.
		// The DOM check comes first, as `unsaved` serialises the whole log.
		const busy = () =>
			!!document.querySelector('dialog[open], input:focus, textarea:focus') || this.unsaved;
		if (busy()) return;
		this.refreshing = true;
		try {
			const sent = this.sent;
			const athletes = await readAthletes(this.account);
			if (sent !== this.sent || busy()) return;
			// Losing the last athlete changes which screen is shown.
			if (!athletes.length) return void (await this.loadRemote());
			const fresh = snapshot(athletes);
			this.error = '';
			if (!changes(this.saved, fresh).length) return;
			this.adopt(this.workspace.role, this.workspace.activeId, athletes, fresh);
		} catch {
			// What is on screen stays usable; the next call tries again.
		} finally {
			this.refreshing = false;
		}
	}

	async createProfile(athlete: Athlete) {
		await createOwnAthlete(athlete);
		await this.loadRemote();
	}

	async signOut() {
		await this.flush();
		if (this.unsaved) return;
		await supabase?.auth.signOut();
		// Starting over is the surest way to leave nothing of this account in memory.
		location.assign('/');
	}

	private pending() {
		if (!this.remote || !this.ready) return [];
		const role = this.workspace.role;
		return changes(this.saved, snapshot(this.workspace.athletes)).filter((c) => writable(role, c));
	}

	get unsaved() {
		return this.pending().length > 0 || this.uploading > 0;
	}

	/** Sends changes one at a time, and tries again later if the connection drops. */
	private flush(): Promise<void> {
		this.sending ??= (async () => {
			clearTimeout(this.retry);
			try {
				for (const change of this.pending()) {
					await send(change);
					this.sent++;
					const key = changeKey(change);
					if (change.removed) this.saved.delete(key);
					else this.saved.set(key, change);
				}
				this.error = '';
			} catch {
				this.error = 'Changes are not saved yet. Keep this page open; it will try again.';
				this.retry = setTimeout(() => this.flush(), 5000);
			}
		})().finally(() => (this.sending = undefined));
		return this.sending;
	}

	save(data = JSON.stringify(this.workspace)) {
		if (!this.ready) return;
		if (this.remote) {
			// A change made while sending goes in the next round.
			return void (this.sending ?? Promise.resolve()).then(() => this.flush());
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

	addAthlete(athlete: Athlete) {
		// Athletes with an account add themselves, by inviting their coach.
		if (!this.isCoach || this.remote) return;
		const id = uid();
		this.workspace.athletes.push({ id, log: emptyLog(athlete, exerciseLibrary) });
		this.select(id);
	}

	/** Built-in and custom exercises first, then the imported catalogue. */
	exercises = $derived.by(() => (this.db ? [...this.db.exercises, ...catalog] : []));
	private byId = $derived(new Map(this.exercises.map((e) => [e.id, e])));

	exercise(id: string) {
		return this.byId.get(id);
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
			exercises: prescribe(found.day, this.exercises, this.db.athlete, this.db.settings.roundTo)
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
		copy.archived = false;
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
