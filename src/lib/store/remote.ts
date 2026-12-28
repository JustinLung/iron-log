/** The signed-in side of the store. Only used when `supabase` is configured. */
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { exerciseLibrary } from '$lib/data/exercises';
import {
	catchUp,
	howToRead,
	parseHeld,
	upsertRows,
	type Held,
	type ItemRow
} from '$lib/domain/rows';
import { same } from '$lib/domain/merge';
import type { Current } from '$lib/domain/send';
import {
	buildAthletes,
	byName,
	TABLES,
	type AthleteRow,
	type Change,
	type ItemRows,
	type Table
} from '$lib/domain/sync';
import type { Athlete, Unit } from '$lib/domain/types';
import { startingSettings } from '$lib/domain/workspace';
import type { Role, Workspace } from '$lib/domain/workspace';
import { keepRows, readRows, writeRows } from './offline';
import { supabase } from './supabase';

const client = () => supabase!;
/** The API returns at most this many rows a request by default. */
const PAGE = 1000;
/** How many ids go in one request, so that its address stays short enough. */
const CHUNK = 100;

/** What migrations 0003 and 0008 add. Without them the app works as before them. */
export const has = { revisions: true, comments: true, seen: true, versions: true };

const code = (error: unknown) => (error as { code?: string } | null)?.code;
const noColumn = (error: unknown) => code(error) === '42703';
const noTable = (error: unknown) => ['42P01', 'PGRST205'].includes(code(error) ?? '');
/** A database function that is not there, so its migration has not been run. */
export const noFunction = (error: unknown) => code(error) === 'PGRST202';

export type Account = { id: string; name: string; role: Role };

/** Asks the auth server, since a missing profile alone could also be a setup fault. */
async function isDeleted() {
	const { error } = await client().auth.getUser();
	return code(error) === 'user_not_found' || error?.name === 'AuthSessionMissingError';
}

export async function readAccount(): Promise<Account | null> {
	const { data, error } = await client().auth.getSession();
	const user = data.session?.user;
	// Offline with an expired token there is no answer either way, which is not being signed out.
	if (!user && isAuthRetryableFetchError(error)) throw error;
	if (!user) return null;
	const profile = await client()
		.from('profiles')
		.select('display_name, is_coach')
		.eq('id', user.id)
		.single();
	if (profile.error) {
		// A deleted account's session stays on the device, and there is no profile behind it.
		if (code(profile.error) !== 'PGRST116' || !(await isDeleted())) throw profile.error;
		await client().auth.signOut({ scope: 'local' });
		return null;
	}
	return {
		id: user.id,
		name: profile.data.display_name,
		role: profile.data.is_coach ? 'coach' : 'athlete'
	};
}

/** What was last read of each athlete, held here and on the device. */
const held = new Map<string, Held>();

const LISTED = 'athlete_id, id, revision';
const FULL = 'athlete_id, id, data, revision';

async function pages(table: Table, athleteIds: string[], columns: string, after?: number) {
	const rows: ItemRow[] = [];
	for (let from = 0; ; from += PAGE) {
		let query = client().from(table).select(columns).in('athlete_id', athleteIds);
		if (after !== undefined) query = query.gt('revision', after);
		const { data, error } = await query
			.order('athlete_id')
			.order('created_at')
			.order('id')
			.range(from, from + PAGE - 1);
		if (error) throw error;
		rows.push(...(data as unknown as ItemRow[]));
		if (data.length < PAGE) return rows;
	}
}

async function download(table: Table, stale: ItemRow[]) {
	const fetched: ItemRow[] = [];
	for (const athlete of new Set(stale.map((r) => r.athlete_id))) {
		const ids = stale.filter((r) => r.athlete_id === athlete).map((r) => r.id);
		for (let from = 0; from < ids.length; from += CHUNK) {
			const { data, error } = await client()
				.from(table)
				.select(FULL)
				.eq('athlete_id', athlete)
				.in('id', ids.slice(from, from + CHUNK));
			if (error) throw error;
			fetched.push(...(data as ItemRow[]));
		}
	}
	return fetched;
}

/** Rows by athlete, with an empty list for one who has none. */
function byAthlete(athleteIds: string[], rows: ItemRow[]) {
	const lists = new Map(athleteIds.map((id) => [id, [] as ItemRow[]]));
	for (const row of rows) lists.get(row.athlete_id)?.push(row);
	return lists;
}

type Versions = Map<string, Held['versions']>;

/** Where every athlete's tables stand. Undefined until migration 0008 has run. */
async function readVersions(athleteIds: string[]): Promise<Versions | undefined> {
	const versions: Versions = new Map(athleteIds.map((id) => [id, {}]));
	for (let from = 0; has.revisions && has.versions; from += PAGE) {
		const { data, error } = await client()
			.from('log_versions')
			.select('athlete_id, table_name, revision, removal')
			.in('athlete_id', athleteIds)
			.order('athlete_id')
			.order('table_name')
			.range(from, from + PAGE - 1);
		if (error) {
			if (!noTable(error)) throw error;
			has.versions = false;
			break;
		}
		for (const { athlete_id, table_name, revision, removal } of data) {
			versions.get(athlete_id)![table_name] = { revision, removal };
		}
		if (data.length < PAGE) return versions;
	}
}

/** A table that has never been written to has no version yet. */
const UNWRITTEN = { revision: 0, removal: 0 };

/** Reads what has moved on since `held`. A list that has not is the one held, not a copy. */
async function readChanged(table: Table, athleteIds: string[], versions?: Versions) {
	const result = new Map<string, ItemRow[]>();
	const all: string[] = [];
	const listed: string[] = [];
	const newer: string[] = [];
	for (const id of athleteIds) {
		const rows = held.get(id)?.rows[table];
		const how = howToRead(
			rows,
			held.get(id)?.versions[table],
			versions && (versions.get(id)![table] ?? UNWRITTEN)
		);
		if (how === 'all') all.push(id);
		else if (how === 'list') listed.push(id);
		else if (how === 'newer') newer.push(id);
		else result.set(id, rows!);
	}
	if (all.length) {
		for (const [id, rows] of byAthlete(all, await pages(table, all, FULL))) result.set(id, rows);
	}
	if (listed.length) {
		const index = byAthlete(listed, await pages(table, listed, LISTED));
		for (const id of listed) {
			const known = held.get(id)!.rows[table]!;
			const { rows, changed } = await catchUp(known, index.get(id)!, (stale) =>
				download(table, stale)
			);
			result.set(id, changed ? rows : known);
		}
	}
	await Promise.all(
		newer.map(async (id) => {
			const { rows, versions } = held.get(id)!;
			const since = await pages(table, [id], FULL, versions[table]!.revision);
			result.set(id, upsertRows(rows[table]!, since));
		})
	);
	return result;
}

async function readAll(table: Table, athleteIds: string[], versions?: Versions) {
	try {
		if (has.revisions) return await readChanged(table, athleteIds, versions);
	} catch (error) {
		if (noColumn(error)) has.revisions = false;
		else if (noTable(error) && table === 'comments') {
			has.comments = false;
			return new Map<string, ItemRow[]>();
		} else throw error;
	}
	try {
		return byAthlete(athleteIds, await pages(table, athleteIds, 'athlete_id, id, data'));
	} catch (error) {
		if (!noTable(error) || table !== 'comments') throw error;
		has.comments = false;
		return new Map<string, ItemRow[]>();
	}
}

/** The rows of every table for these athletes, reading only what is not held already. */
async function readItems(athleteIds: string[]) {
	await Promise.all(
		athleteIds.map(async (id) => {
			if (held.has(id)) return;
			const kept = parseHeld(await readRows(id));
			if (kept) held.set(id, kept);
		})
	);
	// Before the rows: a write in between is then read now and once more, never missed.
	const versions = await readVersions(athleteIds);
	const tables = await Promise.all(TABLES.map((table) => readAll(table, athleteIds, versions)));
	return new Map(
		athleteIds.map((id) => {
			const next: Held = { versions: {}, rows: {} };
			TABLES.forEach((table, i) => {
				next.rows[table] = tables[i].get(id);
				if (versions && has.versions) next.versions[table] = versions.get(id)![table] ?? UNWRITTEN;
			});
			const previous = held.get(id);
			const changed =
				!previous ||
				TABLES.some((table) => next.rows[table] !== previous.rows[table]) ||
				!same(next.versions, previous.versions);
			// Without revisions there is no telling later what has moved.
			if (has.revisions && changed) {
				held.set(id, next);
				// Writing megabytes on every refresh would be waste, so only what changed is written.
				void writeRows(id, JSON.stringify(next));
			}
			return [id, next.rows] as const;
		})
	);
}

/** Every athlete row you may see. Separate, so that it can be asked for alongside the account. */
export async function readAthleteRows() {
	// Without a session the request would only be refused.
	if (!(await client().auth.getSession()).data.session) return [];
	const { data, error } = await client().from('athletes').select('*');
	if (error) throw error;
	return data as (AthleteRow & { profile_id: string })[];
}

type Built = ReturnType<typeof buildAthletes>;
/** Each athlete's log as last built, and what from. */
const built = new Map<string, { row: string; lists: (ItemRow[] | undefined)[]; result: Built }>();

/** Builds an athlete's log again only when their row or one of their lists has changed. */
function build(athlete: AthleteRow, rows: Held['rows'] = {}): Built {
	const row = JSON.stringify(athlete);
	const lists = TABLES.map((table) => rows[table]);
	const last = built.get(athlete.id);
	if (last?.row === row && lists.every((list, i) => list === last.lists[i])) return last.result;
	const result = buildAthletes(
		[athlete],
		() =>
			Object.fromEntries(
				TABLES.map((table, i) => [table, (lists[i] ?? []).map((r) => r.data)])
			) as ItemRows,
		exerciseLibrary
	);
	built.set(athlete.id, { row, lists, result });
	return result;
}

/**
 * A coach gets their accepted athletes, an athlete their own log. An athlete with nothing new comes
 * back as the same object as last time.
 */
export async function readAthletes(account: Account, all = readAthleteRows()) {
	const rows = (await all).filter(
		(a) => (a.profile_id === account.id) === (account.role === 'athlete')
	);
	const ids = rows.map((a) => a.id);
	for (const id of held.keys()) if (!ids.includes(id)) held.delete(id);
	void keepRows(ids);
	if (!rows.length)
		return { athletes: [] as Workspace['athletes'], unreadable: [] as string[], hidden: [] };
	const items = await readItems(ids);
	const results = rows.map((athlete) => build(athlete, items.get(athlete.id)));
	return {
		athletes: results.flatMap((r) => r.athletes).sort(byName),
		unreadable: results.flatMap((r) => r.unreadable),
		hidden: results.flatMap((r) => r.hidden)
	};
}

export async function createOwnAthlete(
	{ name, sex, weightClass, bodyweight }: Athlete,
	unit: Unit
) {
	const profile = { name, sex, weightClass, bodyweight };
	// In kg the database's own defaults apply.
	const settings = unit === 'kg' ? undefined : startingSettings(unit);
	const { error } = await client()
		.from('athletes')
		.insert({ profile, ...(settings && { settings }) });
	if (error) throw error;
}

/**
 * Writes one change. Given a revision, only over that revision, and given null only as a new row;
 * false when the row has moved on, so nothing was written.
 */
export async function send(change: Change, revision?: number | null): Promise<boolean> {
	const { athleteId, table, id, value, removed } = change;
	const data = JSON.parse(value);
	const at = typeof revision === 'number';
	if (table === 'athletes') {
		const update = client()
			.from('athletes')
			.update({ [id]: data })
			.eq('id', athleteId);
		const result = at ? await update.eq('revision', revision).select('id') : await update;
		if (result.error) throw result.error;
		return !at || !!result.data?.length;
	}
	if (removed) {
		if (revision === null) return true;
		const remove = client().from(table).delete().eq('athlete_id', athleteId).eq('id', id);
		const result = at ? await remove.eq('revision', revision).select('id') : await remove;
		if (result.error) throw result.error;
		return !at || !!result.data?.length;
	}
	const row = { athlete_id: athleteId, id, data };
	if (at) {
		const result = await client()
			.from(table)
			.update({ data })
			.eq('athlete_id', athleteId)
			.eq('id', id)
			.eq('revision', revision)
			.select('id');
		if (result.error) throw result.error;
		return !!result.data.length;
	}
	if (revision === null) {
		const result = await client().from(table).insert(row);
		// Someone else made it first.
		if (result.error?.code === '23505') return false;
		if (result.error) throw result.error;
		return true;
	}
	const result = await client().from(table).upsert(row);
	if (result.error) throw result.error;
	return true;
}

export type Link = { coachId: string; athleteId: string; name: string; accepted: boolean };

/** Your coach links, seen from either side, with the name of whoever is on the other end. */
export async function readLinks(account: Account): Promise<Link[]> {
	const links = await client().from('coach_athletes').select('coach_id, athlete_id, accepted_at');
	if (links.error) throw links.error;
	const mine = links.data.filter((l) => (l.coach_id === account.id) === (account.role === 'coach'));
	if (!mine.length) return [];
	// A coach may not read a pending athlete's row, so their name comes from the profile.
	const profiles = await client().from('profiles').select('id, display_name');
	if (profiles.error) throw profiles.error;
	const names = new Map(profiles.data.map((p) => [p.id, p.display_name]));
	const owners = new Map<string, string>();
	if (account.role === 'coach') {
		const invites = await client().rpc('pending_invites');
		if (invites.error) throw invites.error;
		for (const row of invites.data as { athlete_id: string; name: string }[]) {
			owners.set(row.athlete_id, row.name);
		}
	}
	return mine.map((l) => ({
		coachId: l.coach_id,
		athleteId: l.athlete_id,
		accepted: !!l.accepted_at,
		name:
			(account.role === 'coach' ? owners.get(l.athlete_id) : names.get(l.coach_id)) ||
			(account.role === 'coach' ? 'An athlete' : 'a coach who has not set a name')
	}));
}

/** How many athletes' requests the coach has not answered. */
export async function countWaiting(account: Account): Promise<number> {
	const { data, error } = await client()
		.from('coach_athletes')
		.select('athlete_id')
		.eq('coach_id', account.id)
		.is('accepted_at', null);
	if (error) throw error;
	return data.length;
}

/** The token in the coach's own invite link. With `reset` the old link stops working. */
export async function readInvite(reset = false): Promise<string> {
	const { data, error } = await client().rpc(reset ? 'reset_coach_invite' : 'coach_invite');
	if (error) throw error;
	return data as string;
}

export type Invited = { coach: string; connected: boolean };

/** Who an invite link is from. Null when the link does not work. */
export async function checkInvite(invite: string): Promise<Invited | null> {
	const { data, error } = await client().rpc('check_invite', { invite });
	if (error) throw error;
	return data as Invited | null;
}

/** Connects the athlete to the coach of an invite link. Null when the link does not work. */
export async function joinCoach(invite: string): Promise<string | null> {
	const { data, error } = await client().rpc('join_coach', { invite });
	if (error) throw error;
	return data as string | null;
}

/**
 * The invite an account was created from. It is kept with the account, so that confirming the
 * email address in another tab or on another device still connects.
 */
export async function signupInvite(): Promise<string | null> {
	const { data } = await client().auth.getSession();
	if (!data.session?.user.user_metadata?.invite) return null;
	// The session is a copy: it may have been used since, here or on another device.
	const { data: fresh, error } = await client().auth.getUser();
	if (error) throw error;
	const invite: unknown = fresh.user.user_metadata?.invite;
	return typeof invite === 'string' && invite ? invite : null;
}

export async function forgetSignupInvite() {
	const { error } = await client().auth.updateUser({ data: { invite: null } });
	if (error) throw error;
}

export async function acceptLink(link: Link) {
	const { error } = await client()
		.from('coach_athletes')
		.update({ accepted_at: new Date().toISOString() })
		.eq('coach_id', link.coachId)
		.eq('athlete_id', link.athleteId);
	if (error) throw error;
}

export async function removeLink(link: Pick<Link, 'coachId' | 'athleteId'>) {
	const { error } = await client()
		.from('coach_athletes')
		.delete()
		.eq('coach_id', link.coachId)
		.eq('athlete_id', link.athleteId);
	if (error) throw error;
}

/** What the database holds for a change's row or column now. */
export async function readCurrent(change: Change): Promise<Current> {
	const { athleteId, table, id } = change;
	const column = table === 'athletes' ? id : 'data';
	const columns: string = has.revisions ? `${column}, revision` : column;
	const result =
		table === 'athletes'
			? await client().from('athletes').select(columns).eq('id', athleteId).maybeSingle()
			: await client()
					.from(table)
					.select(columns)
					.eq('athlete_id', athleteId)
					.eq('id', id)
					.maybeSingle();
	if (result.error) {
		if (!has.revisions || !noColumn(result.error)) throw result.error;
		has.revisions = false;
		return readCurrent(change);
	}
	const row = result.data as unknown as Record<string, unknown> | null;
	return {
		value: row ? JSON.stringify(row[column]) : null,
		...(has.revisions && { revision: row ? (row.revision as number) : null })
	};
}

/** What this profile has opened on any device. Empty until migration 0003 has run. */
export async function readSeen(): Promise<Record<string, string>> {
	const seen: Record<string, string> = {};
	for (let from = 0; has.seen; from += PAGE) {
		const { data, error } = await client()
			.from('seen')
			.select('key, signature')
			.order('key')
			.range(from, from + PAGE - 1);
		if (error) {
			if (noTable(error)) has.seen = false;
			else throw error;
			break;
		}
		for (const row of data) seen[row.key] = row.signature;
		if (data.length < PAGE) break;
	}
	return seen;
}

export async function writeSeen(entries: Record<string, string>) {
	const rows = Object.entries(entries).map(([key, signature]) => ({ key, signature }));
	if (!rows.length || !has.seen) return;
	const { error } = await client().from('seen').upsert(rows);
	if (error && !noTable(error)) throw error;
}
