/** Just enough of Supabase's HTTP API for the app, answered inside the browser test. */
import type { BrowserContext, Route } from '@playwright/test';

type Row = Record<string, unknown>;

export const USER = { id: '11111111-1111-1111-1111-111111111111', email: 'anna@example.com' };
export const ATHLETE = '22222222-2222-2222-2222-222222222222';

export function fakeSupabase() {
	let revision = 0;
	const tables: Record<string, Row[]> = {
		profiles: [{ id: USER.id, display_name: 'Anna', is_coach: false }],
		athletes: [
			{
				id: ATHLETE,
				profile_id: USER.id,
				profile: { name: 'Anna', sex: 'female', weightClass: '63', bodyweight: 62 },
				settings: { roundTo: 2.5, unit: 'kg', restTimerSound: true },
				training_max: { squat: 100, bench: 60, deadlift: 120 },
				velocity_tracking: false,
				revision: ++revision
			}
		]
	};
	const fake = {
		tables,
		files: new Set<string>(),
		/** True while uploads cannot get through. */
		uploadsFail: false,
		/** True while uploads are never answered. */
		uploadsHang: false,
		/** What to answer on a path, such as a database function's. */
		replies: {} as Record<string, unknown>,
		/** The bodies posted to those paths, in order. */
		posted: [] as unknown[],
		rows: (table: string) => (tables[table] ??= []),
		/** Connects Anna to a coach, without which she can add no video. */
		coached() {
			fake.rows('coach_athletes').push({
				coach_id: 'kim',
				athlete_id: ATHLETE,
				accepted_at: '2026-01-01T00:00:00Z'
			});
		},
		add(table: string, data: Row) {
			fake.rows(table).push({ athlete_id: ATHLETE, id: data.id, data, revision: ++revision });
		},
		attach: (context: BrowserContext) => context.route('http://supabase.test/**', answer)
	};

	const cors = {
		'access-control-allow-origin': '*',
		'access-control-allow-headers': '*',
		'access-control-allow-methods': '*',
		'access-control-expose-headers': 'location, upload-offset, upload-length, tus-resumable'
	};
	const json = (route: Route, body: unknown, status = 200) =>
		route.fulfill({ status, headers: cors, contentType: 'application/json', json: body });

	/** The filters the app uses: eq and in. */
	function matching(table: string, params: URLSearchParams) {
		return fake.rows(table).filter((row) =>
			[...params].every(([column, filter]) => {
				const [op, ...rest] = filter.split('.');
				const value = rest.join('.');
				if (op === 'eq') return String(row[column]) === value;
				if (op !== 'in') return true;
				return value.slice(1, -1).replaceAll('"', '').split(',').includes(String(row[column]));
			})
		);
	}

	async function answer(route: Route) {
		const request = route.request();
		const url = new URL(request.url());
		const method = request.method();
		if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });

		if (url.pathname in fake.replies) {
			if (method === 'POST') fake.posted.push(request.postDataJSON());
			return json(route, fake.replies[url.pathname]);
		}

		if (url.pathname === '/auth/v1/token') {
			const exp = Math.floor(Date.now() / 1000) + 3600;
			const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
			return json(route, {
				access_token: `${part({ alg: 'HS256' })}.${part({ sub: USER.id, exp })}.sig`,
				token_type: 'bearer',
				expires_in: 3600,
				expires_at: exp,
				refresh_token: 'refresh',
				user: { ...USER, aud: 'authenticated', user_metadata: {}, app_metadata: {} }
			});
		}

		if (url.pathname === '/auth/v1/user' && method === 'PUT') {
			const body = request.postDataJSON();
			fake.posted.push(body);
			return json(route, { ...USER, ...(body.email && { new_email: body.email }) });
		}

		// Asked about an account that has been deleted.
		if (url.pathname === '/auth/v1/user' && !fake.rows('profiles').length) {
			return json(route, { code: 403, error_code: 'user_not_found', msg: 'User not found' }, 403);
		}

		// A signed address for a video: asked for with a POST, then played with a GET.
		if (url.pathname.startsWith('/storage/v1/object/sign/')) {
			if (method === 'GET') return route.fulfill({ headers: cors, contentType: 'video/mp4' });
			const signed = url.pathname.replace('/storage/v1', '');
			return json(route, { signedURL: `${signed}?token=signed` });
		}

		if (url.pathname.startsWith('/storage/v1/upload/resumable')) {
			if (fake.uploadsFail) return route.abort('internetdisconnected');
			if (fake.uploadsHang) return;
			const name = /objectName ([^,]+)/.exec(request.headers()['upload-metadata'] ?? '')?.[1];
			if (name) fake.files.add(Buffer.from(name, 'base64').toString());
			return route.fulfill({
				status: 201,
				headers: {
					...cors,
					location: `${url.origin}/storage/v1/upload/resumable/one`,
					'upload-offset': request.headers()['upload-length'] ?? '0',
					'tus-resumable': '1.0.0'
				}
			});
		}

		if (url.pathname === '/rest/v1/rpc/delete_account') {
			if (fake.files.size) return json(route, { code: '55000', message: 'videos left' }, 400);
			for (const name of Object.keys(tables)) tables[name] = [];
			return json(route, null);
		}
		if (url.pathname === '/storage/v1/object/list/training-videos') {
			const folder = `${request.postDataJSON().prefix}/`;
			const inside = [...fake.files].filter((f) => f.startsWith(folder));
			return json(
				route,
				inside.map((f) => ({ name: f.slice(folder.length) }))
			);
		}
		if (url.pathname === '/storage/v1/object/training-videos' && method === 'DELETE') {
			const paths = request.postDataJSON().prefixes as string[];
			for (const path of paths) fake.files.delete(path);
			return json(
				route,
				paths.map((name) => ({ name }))
			);
		}

		const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
		if (!table) return json(route, []);
		const params = new URLSearchParams(url.search);
		for (const key of ['select', 'order', 'offset', 'limit', 'on_conflict', 'columns']) {
			params.delete(key);
		}
		const single = request.headers()['accept']?.includes('vnd.pgrst.object');
		if (method === 'GET') {
			const found = matching(table, params);
			// As PostgREST answers when exactly one row was asked for and there is none.
			if (single && !found.length) {
				return json(route, { code: 'PGRST116', message: 'No rows' }, 406);
			}
			return json(route, single ? found[0] : found);
		}
		if (method === 'POST') {
			const body = request.postDataJSON();
			for (const row of [body].flat() as Row[]) {
				const rows = fake.rows(table);
				const at = rows.findIndex((r) => r.athlete_id === row.athlete_id && r.id === row.id);
				const next = { ...row, revision: ++revision };
				if (at < 0 || table === 'seen') rows.push(next);
				else rows[at] = next;
			}
			return json(route, [], 201);
		}
		const found = matching(table, params);
		if (method === 'PATCH') {
			for (const row of found) Object.assign(row, request.postDataJSON(), { revision: ++revision });
		}
		if (method === 'DELETE') tables[table] = fake.rows(table).filter((r) => !found.includes(r));
		return json(
			route,
			found.map((r) => ({ id: r.id }))
		);
	}

	return fake;
}
