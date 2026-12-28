/** The signed-in side of the store. Only used when `supabase` is configured. */
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { exerciseLibrary } from '$lib/data/exercises';
import { catchUp, parseRows, type ItemRow } from '$lib/domain/sync/rows';
import type { Current } from '$lib/domain/sync/send';
import {
	buildAthletes,
	TABLES,
	type AthleteRow,
	type Change,
	type ItemRows,
	type Table
} from '$lib/domain/sync/sync';
import type { Athlete, Unit } from '$lib/domain/types';
import { startingSettings } from '$lib/domain/workspace';
import type { Role, Workspace } from '$lib/domain/workspace';
import { readRows, writeRows } from '../sync/offline';
import { supabase } from './supabase';

const client = () => supabase!;
/** The API returns at most this many rows a request by default. */
const PAGE = 1000;
/** How many ids go in one request, so that its address stays short enough. */
const CHUNK = 100;

/** What migration 0003 adds. Without it the app works as before it. */
export const has = { revisions: true, comments: true, seen: true };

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

/** Changes your own name, as the other side of a coach link sees it. Needs migration 0009. */
export async function renameAccount(id: string, name: string) {
	// `single` turns a write that matched no row into an error.
	const { error } = await client()
		.from('profiles')
		.update({ display_name: name })
		.eq('id', id)
		.select('id')
		.single();
	if (error) throw error;
}

/** The id of your own athlete, whose folder holds your videos. */
export async function ownAthleteId(account: string) {
	const { data, error } = await client()
		.from('athletes')
		.select('id')
		.eq('profile_id', account)
		.maybeSingle();
	if (error) throw error;
	return data?.id as string | undefined;
}

/** Needs migration 0010. Refused with code 55000 while your videos are still stored. */
export async function deleteOwnAccount() {
	const { error } = await client().rpc('delete_account');
	if (error) throw error;
}

/** What was last read of each table, held here and on the device. */
const read = new Map<Table, ItemRow[]>();

async function pages(table: Table, athleteIds: string[], columns: string) {
	const rows: ItemRow[] = [];
	for (let from = 0; ; from += PAGE) {
		const { data, error } = await client()
			.from(table)
			.select(columns)
			.in('athlete_id', athleteIds)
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
				.select('athlete_id, id, data, revision')
				.eq('athlete_id', athlete)
				.in('id', ids.slice(from, from + CHUNK));
			if (error) throw error;
			fetched.push(...(data as ItemRow[]));
		}
	}
	return fetched;
}

function keep(table: Table, rows: ItemRow[]) {
	read.set(table, rows);
	void writeRows(table, JSON.stringify(rows));
}

/** Lists every row by revision, then downloads the ones not already held. */
async function readChanged(table: Table, athleteIds: string[]) {
	const known = read.get(table) ?? parseRows(await readRows(table));
	if (!known) {
		const all = await pages(table, athleteIds, 'athlete_id, id, data, revision');
		keep(table, all);
		return all;
	}
	const index = await pages(table, athleteIds, 'athlete_id, id, revision');
	const { rows, changed } = await catchUp(known, index, (stale) => download(table, stale));
	// Writing megabytes on every refresh would be waste.
	if (changed) keep(table, rows);
	else read.set(table, rows);
	return rows;
}

async function readAll(table: Table, athleteIds: string[]): Promise<ItemRow[]> {
	try {
		if (has.revisions) return await readChanged(table, athleteIds);
	} catch (error) {
		if (noColumn(error)) has.revisions = false;
		else if (noTable(error) && table === 'comments') {
			has.comments = false;
			return [];
		} else throw error;
	}
	try {
		return await pages(table, athleteIds, 'athlete_id, id, data');
	} catch (error) {
		if (!noTable(error) || table !== 'comments') throw error;
		has.comments = false;
		return [];
	}
}

/** Every athlete row you may see. Separate, so that it can be asked for alongside the account. */
export async function readAthleteRows() {
	// Without a session the request would only be refused.
	if (!(await client().auth.getSession()).data.session) return [];
	const { data, error } = await client().from('athletes').select('*');
	if (error) throw error;
	return data as (AthleteRow & { profile_id: string })[];
}

/** A coach gets their accepted athletes, an athlete their own log. */
export async function readAthletes(account: Account, all = readAthleteRows()) {
	const rows = (await all).filter(
		(a) => (a.profile_id === account.id) === (account.role === 'athlete')
	);
	if (!rows.length)
		return { athletes: [] as Workspace['athletes'], unreadable: [] as string[], hidden: [] };
	const ids = rows.map((a) => a.id);
	const tables = await Promise.all(TABLES.map((table) => readAll(table, ids)));
	return buildAthletes(
		rows,
		(athleteId) =>
			Object.fromEntries(
				TABLES.map((table, i) => [
					table,
					tables[i].filter((r) => r.athlete_id === athleteId).map((r) => r.data)
				])
			) as ItemRows,
		exerciseLibrary
	);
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
