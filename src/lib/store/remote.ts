/** The signed-in side of the store. Only used when `supabase` is configured. */
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { exerciseLibrary } from '$lib/data/exercises';
import {
	buildAthletes,
	type AthleteRow,
	type Change,
	type ItemRows,
	type Table
} from '$lib/domain/sync';
import type { Athlete } from '$lib/domain/types';
import type { Role, Workspace } from '$lib/domain/workspace';
import { supabase } from './supabase';

const client = () => supabase!;
const TABLES: Table[] = ['programs', 'sessions', 'records', 'competitions', 'custom_exercises'];
/** The API returns at most this many rows a request by default. */
const PAGE = 1000;

export type Account = { id: string; name: string; role: Role };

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
	if (profile.error) throw profile.error;
	return {
		id: user.id,
		name: profile.data.display_name,
		role: profile.data.is_coach ? 'coach' : 'athlete'
	};
}

async function readAll(table: Table, athleteIds: string[]) {
	const rows: { athlete_id: string; data: unknown }[] = [];
	for (let from = 0; ; from += PAGE) {
		const { data, error } = await client()
			.from(table)
			.select('athlete_id, data')
			.in('athlete_id', athleteIds)
			.order('athlete_id')
			.order('created_at')
			.order('id')
			.range(from, from + PAGE - 1);
		if (error) throw error;
		rows.push(...data);
		if (data.length < PAGE) return rows;
	}
}

/** A coach gets their accepted athletes, an athlete their own log. */
export async function readAthletes(account: Account) {
	const query = client().from('athletes').select('*');
	const { data, error } = await query;
	if (error) throw error;
	const rows = (data as (AthleteRow & { profile_id: string })[]).filter(
		(a) => (a.profile_id === account.id) === (account.role === 'athlete')
	);
	if (!rows.length) return { athletes: [] as Workspace['athletes'], unreadable: [] as string[] };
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

export async function createOwnAthlete({ name, sex, weightClass, bodyweight }: Athlete) {
	const profile = { name, sex, weightClass, bodyweight };
	const { error } = await client().from('athletes').insert({ profile });
	if (error) throw error;
}

export async function send(change: Change) {
	const { athleteId, table, id, value, removed } = change;
	const data = JSON.parse(value);
	const result =
		table === 'athletes'
			? await client()
					.from('athletes')
					.update({ [id]: data })
					.eq('id', athleteId)
			: removed
				? await client().from(table).delete().eq('athlete_id', athleteId).eq('id', id)
				: await client().from(table).upsert({ athlete_id: athleteId, id, data });
	if (result.error) throw result.error;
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
			(account.role === 'coach' ? 'An athlete' : 'Your coach')
	}));
}

export async function inviteCoach(email: string) {
	const { error } = await client().rpc('invite_coach', { email });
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
export async function readCurrent({ athleteId, table, id }: Change): Promise<string | null> {
	const result =
		table === 'athletes'
			? await client().from('athletes').select(id).eq('id', athleteId).maybeSingle()
			: await client()
					.from(table)
					.select('data')
					.eq('athlete_id', athleteId)
					.eq('id', id)
					.maybeSingle();
	if (result.error) throw result.error;
	const row = result.data as unknown as Record<string, unknown> | null;
	return row ? JSON.stringify(row[table === 'athletes' ? id : 'data']) : null;
}
