import { expect, test, type Page } from '@playwright/test';
import { ATHLETE, fakeSupabase, USER } from './fake-supabase';

const record = {
	id: 'r1',
	exerciseId: 'comp-squat',
	kind: 'gym',
	weight: 100,
	reps: 1,
	date: '2026-01-01',
	videoUrl: ''
};
const clip = { name: 'pr.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not really a video') };

async function signIn(page: Page, path = '/records') {
	await page.goto(path);
	await page.getByLabel('Email').fill(USER.email);
	await page.getByLabel('Password').fill('test-password');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('main')).toBeVisible();
}

test('an edit is saved to the account', async ({ page, context }) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await signIn(page);
	await page.getByRole('button', { name: 'Add record' }).click();
	await page.getByLabel(/^Weight/).fill('105');
	await page.getByRole('button', { name: 'Save record' }).click();
	await expect.poll(() => fake.rows('records').length).toBe(1);
});

test('a deleted account is signed out, not stuck loading', async ({ page, context }) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await signIn(page);
	fake.tables.profiles = [];
	await page.reload();
	await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('an athlete without a coach is not offered a video upload', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('records', record);
	await fake.attach(context);
	await signIn(page);
	await expect(page.getByRole('button', { name: 'Add record' })).toBeVisible();
	await expect(page.locator('input[type=file]')).toHaveCount(0);
});

test('a video waits through a reload and goes on its record later', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('records', record);
	fake.coached();
	fake.uploadsFail = true;
	await fake.attach(context);
	await signIn(page);
	await page.locator('input[type=file]').setInputFiles(clip);
	await expect(page.getByText('1 video is waiting to upload')).toBeVisible();

	await page.reload();
	await expect(page.getByText('1 video is waiting to upload')).toBeVisible();

	fake.uploadsFail = false;
	await page.reload();
	await expect(page.getByRole('button', { name: /^Watch video/ })).toBeVisible();
	await expect(page.getByText('waiting to upload')).toHaveCount(0);
	const saved = () => (fake.rows('records')[0].data as { video?: { id: string } }).video;
	await expect.poll(saved).toBeTruthy();
	expect(fake.files).toContain(`${ATHLETE}/${saved()!.id}`);
});

test('cancelling an upload stops the transfer', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('records', record);
	fake.coached();
	fake.uploadsHang = true;
	await fake.attach(context);
	await signIn(page);
	const transfer = (request: { url(): string; method(): string }) =>
		request.url().includes('/upload/resumable') && request.method() === 'POST';
	const started = page.waitForRequest(transfer);
	await page.locator('input[type=file]').setInputFiles(clip);
	await started;
	const stopped = page.waitForEvent('requestfailed', transfer);
	await page.getByRole('button', { name: /^Video waiting to upload/ }).click();
	await page.getByRole('button', { name: 'Cancel upload' }).click();
	await stopped;
	await expect(page.locator('input[type=file]')).toBeEnabled();
	await page.reload();
	await expect(page.locator('input[type=file]')).toBeEnabled();
	await expect(page.getByText('waiting to upload')).toHaveCount(0);
});

test('a local log is imported', async ({ page, context }) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await signIn(page, '/settings');
	const log = {
		version: 1,
		athlete: {
			name: 'Anna',
			sex: 'female',
			weightClass: '63',
			bodyweight: 62,
			trainingMax: { squat: 100, bench: 60, deadlift: 120 }
		},
		settings: { roundTo: 2.5, unit: 'kg', restTimerSound: true },
		exercises: [],
		programs: [],
		sessions: [],
		records: [record],
		competitions: []
	};
	await page
		.getByRole('region', { name: 'Import a local log' })
		.locator('input[type=file]')
		.setInputFiles({
			name: 'log.json',
			mimeType: 'application/json',
			buffer: Buffer.from(JSON.stringify(log))
		});
	await page.getByRole('button', { name: 'Add them' }).click();
	await expect(page.getByText('Saved 1 record.')).toBeVisible();
	expect(fake.rows('records')).toHaveLength(1);
});

/** A program with one training day, planned for today. */
function programForToday() {
	const now = new Date();
	const sinceMonday = (now.getDay() + 6) % 7;
	const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMonday);
	const startDate = monday.toLocaleDateString('sv');
	const set = { id: 's1', type: 'working', sets: 1, reps: 5, weight: 80, percent: null, rpe: null };
	const exercise = { id: 'e1', exerciseId: 'comp-squat', restSec: 180, sets: [set] };
	const day = {
		id: 'd1',
		name: 'Squat day',
		weekday: sinceMonday,
		durationMin: 60,
		exercises: [exercise]
	};
	const week = { id: 'w1', days: [day] };
	const block = { id: 'b1', name: 'Base', startDate, status: 'active', weeks: [week] };
	return { id: 'p1', name: 'Meet prep', startDate, archived: false, blocks: [block] };
}

test('a workout in progress is offered as Resume, not Start', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('programs', programForToday());
	await fake.attach(context);
	await signIn(page, '/sessions');
	const header = page.getByRole('banner');
	const nav = page.getByRole('complementary');
	const resume = page.getByRole('button', { name: 'Resume Squat day' });
	const start = page.getByRole('button', { name: 'Start Squat day' });

	await expect(header.getByRole('button', { name: 'Start workout' })).toBeVisible();
	await start.click();
	await expect(page).toHaveURL(/\/sessions\/.+/);
	const workout = page.url();
	// Waits for the page before counting what is not on it.
	await expect(header.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
	await expect(header.getByRole('button', { name: /workout$/ })).toHaveCount(0);

	await nav.getByRole('link', { name: 'Sessions' }).click();
	await expect(resume).toBeVisible();
	await expect(start).toHaveCount(0);
	await expect(header.getByRole('button', { name: 'Resume workout' })).toBeVisible();

	await nav.getByRole('link', { name: 'Dashboard' }).click();
	await expect(resume).toBeVisible();
	await expect(start).toHaveCount(0);

	await page.setViewportSize({ width: 375, height: 812 });
	await expect(resume).toBeVisible();
	await resume.click();
	await expect(page).toHaveURL(workout);
	await expect(header.getByRole('button', { name: /workout$/ })).toHaveCount(0);
});

async function pickLargeVideo(page: Page, frames = 45) {
	// A second of real video, padded past the limit with a box that players skip.
	await page.evaluate(async (frames) => {
		const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 });
		const paint = canvas.getContext('2d')!;
		const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/mp4' });
		const parts: Blob[] = [];
		recorder.ondataavailable = (e) => parts.push(e.data);
		recorder.start();
		for (let frame = 0; frame < frames; frame++) {
			paint.fillStyle = `hsl(${frame * 8} 80% 50%)`;
			paint.fillRect(0, 0, 1280, 960);
			await new Promise((done) => setTimeout(done, 33));
		}
		await new Promise((done) => ((recorder.onstop = done), recorder.stop()));
		const padding = new Uint8Array(55 * 1024 * 1024);
		new DataView(padding.buffer).setUint32(0, padding.length);
		padding.set(
			[...'free'].map((c) => c.charCodeAt(0)),
			4
		);
		const data = new DataTransfer();
		data.items.add(new File([...parts, padding], 'big.mp4', { type: 'video/mp4' }));
		const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
		input.files = data.files;
		input.dispatchEvent(new Event('change', { bubbles: true }));
	}, frames);
}

test('a large video can be made smaller before it is sent', async ({ page, context }) => {
	test.setTimeout(90_000);
	const fake = fakeSupabase();
	fake.add('records', record);
	fake.coached();
	await fake.attach(context);
	await signIn(page);

	await pickLargeVideo(page);

	await expect(page.getByText(/This video is 5\d MB/)).toBeVisible();
	await page.getByRole('button', { name: 'Make it smaller (720p)' }).click();
	await expect(page.getByRole('button', { name: /^Watch video/ })).toBeVisible({ timeout: 60_000 });
	const video = (fake.rows('records')[0].data as { video: { name: string; size: number } }).video;
	expect(video.name).toBe('big-720p.mp4');
	expect(video.size).toBeLessThan(5 * 1024 * 1024);
});

test('making a video smaller can be cancelled', async ({ page, context }) => {
	test.setTimeout(90_000);
	const fake = fakeSupabase();
	fake.add('records', record);
	fake.coached();
	await fake.attach(context);
	await signIn(page);
	// Long enough that the conversion is still going when it is cancelled.
	await pickLargeVideo(page, 450);
	await page.getByRole('button', { name: 'Make it smaller (720p)' }).click();
	const cancel = page.getByRole('button', { name: /^Cancel making the video smaller/ });
	await cancel.click();
	await expect(cancel).toHaveCount(0);
	await expect(page.locator('input[type=file]')).toBeEnabled();
	await expect(page.getByRole('alert')).toHaveCount(0);
	expect(fake.files.size).toBe(0);
});

test('a saved record that is invalid is warned about rather than silently missing', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	fake.add('records', { ...record, weight: -1 });
	await fake.attach(context);
	await signIn(page);
	await expect(
		page.getByRole('alert').filter({ hasText: '1 record cannot be shown' })
	).toBeVisible();
	expect(fake.rows('records')).toHaveLength(1);
});

// Narrow panels stack each session; wide ones keep the table. Both must show every value.
test('the session log fits narrow and wide screens', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('sessions', {
		id: 's1',
		dayId: null,
		name: 'Competition squat and paused bench',
		week: 'Strength block, week 3',
		date: '2026-09-30',
		status: 'in_progress',
		startedAt: null,
		durationMin: 125,
		notes: '',
		exercises: []
	});
	await fake.attach(context);
	await signIn(page, '/sessions');
	const log = page.getByRole('region', { name: 'Log' });
	for (const width of [320, 375, 640, 768, 1280]) {
		await page.setViewportSize({ width, height: 812 });
		for (const text of ['In progress', '125 min', '0 kg']) {
			await expect(
				log.getByText(text).filter({ visible: true }),
				`${text} at ${width}px`
			).toBeInViewport({ ratio: 1 });
		}
		expect(
			await log.evaluate((el) => el.scrollWidth - el.clientWidth),
			`overflow at ${width}px`
		).toBe(0);
	}
});

test('mark all read clears every workout notice, on the account too', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	// A coach sees other people's athletes, not their own.
	fake.rows('athletes')[0].profile_id = '33333333-3333-3333-3333-333333333333';
	const date = new Date().toLocaleDateString('sv');
	// More than are listed, so that the hidden ones must not move up into the list.
	for (let i = 1; i <= 12; i++) {
		fake.add('sessions', {
			id: `n${i}`,
			date,
			dayId: null,
			week: 'Week 1',
			durationMin: 60,
			name: `Session ${i}`,
			status: 'completed',
			startedAt: null,
			notes: '',
			exercises: []
		});
	}
	await fake.attach(context);
	await signIn(page, '/');
	const bell = page.getByRole('button', { name: /^Notifications/ });
	await expect(bell).toHaveAccessibleName('Notifications, 10');
	await bell.click();
	await page.getByRole('button', { name: 'Mark all read' }).click();

	await expect(bell).toHaveAccessibleName('Notifications, 0');
	await expect(bell).toBeFocused();
	await expect(page.getByText('Nothing needs your attention.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Mark all read' })).toHaveCount(0);
	await expect.poll(() => fake.rows('seen').length).toBe(12);
	// Read from the account alone, as another device would.
	await page.evaluate(() => localStorage.removeItem('ironlog:seen'));
	await page.reload();
	await expect(bell).toHaveAccessibleName('Notifications, 0');
});

test('the kept copy opens the app while the database is slow', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('records', record);
	await fake.attach(context);
	await signIn(page);
	await expect(page.getByRole('main')).toContainText('100');
	// The copy is written after the app is shown.
	await expect.poll(() => page.evaluate(() => caches.has('ironlog-log'))).toBe(true);

	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await context.route('http://supabase.test/rest/**', async (route) => {
		await held;
		await route.fallback();
	});
	(fake.rows('records')[0].data as { weight: number }).weight = 110;
	fake.rows('records')[0].revision = 1000;
	await page.reload();
	await expect(page.getByRole('main')).toContainText('100', { timeout: 2000 });
	await expect(page.getByText('Not connected')).toBeVisible();

	release();
	await expect(page.getByRole('main')).toContainText('110');
	await expect(page.getByText('Not connected')).toHaveCount(0);
});

test('a reload downloads only the rows that changed', async ({ page, context }) => {
	const fake = fakeSupabase();
	const kept = { ...record, weight: 101 };
	fake.add('records', kept);
	await fake.attach(context);
	const downloads: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		const columns = url.searchParams.get('select')?.split(',') ?? [];
		if (url.pathname === '/rest/v1/records' && columns.includes('data')) {
			downloads.push(url.search);
		}
	});
	await signIn(page);
	await expect(page.getByText('101 kg').first()).toBeVisible();
	expect(downloads).toHaveLength(1);

	const listed = () => page.waitForResponse((r) => r.url().includes('/rest/v1/records'));
	const response = listed();
	await page.reload();
	await response;
	expect(downloads).toHaveLength(1);

	const row = fake.rows('records')[0];
	Object.assign(row, { data: { ...kept, weight: 111 }, revision: 1000 });
	await page.reload();
	await expect(page.getByText('111 kg').first()).toBeVisible();
	expect(downloads).toHaveLength(2);
});

const INVITE = '3f2b8c1e-9d4a-4e6f-8a2b-1c5d7e9f0a3b';

test('opening an invite link and signing in asks to connect to the coach', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	fake.replies['/rest/v1/rpc/check_invite'] = { coach: 'Coach Kim', connected: false };
	fake.replies['/rest/v1/rpc/join_coach'] = 'Coach Kim';
	await page.goto(`/?invite=${INVITE}`);
	await expect(page.getByText('Your coach invited you.')).toBeVisible();
	await page.getByRole('button', { name: 'I already have an account' }).click();
	await page.getByLabel('Email').fill(USER.email);
	await page.getByLabel('Password').fill('test-password');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();

	await expect(page.getByText('Connect to Coach Kim?')).toBeVisible();
	await expect(page).not.toHaveURL(/invite/);
	await page.getByRole('button', { name: 'Connect', exact: true }).click();
	await expect(page.getByText('You are connected to Coach Kim')).toBeVisible();
	await page.reload();
	await expect(page.getByRole('main')).toBeVisible();
	// Asked once, joined once.
	expect(fake.posted).toEqual([{ invite: INVITE }, { invite: INVITE }]);
});

test('the coach has an invite link to send', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	fake.rows('athletes')[0].profile_id = '33333333-3333-3333-3333-333333333333';
	await fake.attach(context);
	fake.replies['/rest/v1/rpc/coach_invite'] = INVITE;
	await signIn(page, '/athletes');
	await page.getByRole('button', { name: 'Invite athletes' }).click();
	await expect(page.getByLabel('Your invite link')).toHaveValue(
		`http://localhost:5190/?invite=${INVITE}`
	);
	await expect(page.getByLabel("Coach's email")).toHaveCount(0);

	// The question about a new link stacks on the dialog, which stays when it is turned down.
	await page.getByRole('button', { name: 'New link' }).click();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByLabel('Your invite link')).toBeVisible();
});

test('a long list of athletes can be searched', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	const [first] = fake.rows('athletes');
	fake.tables.athletes = Array.from({ length: 30 }, (_, i) => ({
		...first,
		id: `athlete-${i}`,
		profile_id: `profile-${i}`,
		profile: { ...(first.profile as object), name: `Lifter ${i + 1}` }
	}));
	await fake.attach(context);
	await signIn(page, '/athletes');
	const list = page.getByRole('list', { name: 'Athletes' });
	await expect(list.getByRole('listitem')).toHaveCount(30);
	// Inviting does not need scrolling past them.
	await expect(page.getByRole('button', { name: 'Invite athletes' })).toBeInViewport();

	await page.getByRole('searchbox', { name: 'Search athletes' }).fill('lifter 17');
	await expect(list.getByRole('listitem')).toHaveCount(1);
	await page.getByRole('searchbox', { name: 'Search athletes' }).fill('nobody');
	await expect(list).toContainText('No athlete matches');
});

test('a new athlete’s account keeps the invite for after the email check', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	// No session: the address has to be confirmed first.
	fake.replies['/auth/v1/signup'] = { id: USER.id, email: USER.email };
	await page.goto(`/?invite=${INVITE}`);
	await page.getByLabel('Name').fill('Anna');
	await page.getByLabel('Email').fill(USER.email);
	await page.getByLabel('Password').fill('test-password');
	await page.getByRole('button', { name: 'Create account', exact: true }).click();
	await expect(page.getByText('Check your email')).toBeVisible();
	expect(fake.posted).toMatchObject([{ data: { name: 'Anna', invite: INVITE } }]);
});

test('a connected athlete can disconnect from their coach', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles').push({ id: 'kim', display_name: 'Coach Kim', is_coach: true });
	fake.rows('coach_athletes').push({
		coach_id: 'kim',
		athlete_id: ATHLETE,
		accepted_at: '2026-01-01T00:00:00Z'
	});
	await fake.attach(context);
	await signIn(page, '/profile');
	const coach = page.getByRole('region', { name: 'Your coach' });
	await expect(coach.getByText('You are connected to Coach Kim.')).toBeVisible();
	await coach.getByRole('button', { name: 'Disconnect Coach Kim' }).click();
	await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
	await expect(coach.getByText('Not connected to a coach.')).toBeVisible();
});

test('a coach can change the name their athletes see', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	fake.rows('athletes')[0].profile_id = '33333333-3333-3333-3333-333333333333';
	await fake.attach(context);
	await signIn(page, '/profile');
	const name = page.getByLabel('Your name, as your athletes see it');
	await name.fill('Coach Kim');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByText('Name saved.')).toBeVisible();
	expect(fake.rows('profiles')[0].display_name).toBe('Coach Kim');
	await page.reload();
	await expect(name).toHaveValue('Coach Kim');
});

test('a new training day opens, not an earlier empty one', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	fake.rows('athletes')[0].profile_id = '33333333-3333-3333-3333-333333333333';
	const program = programForToday();
	const week = program.blocks[0].weeks[0];
	week.days = [{ id: 'old', name: 'New session', weekday: 0, durationMin: 75, exercises: [] }];
	fake.add('programs', program);
	await fake.attach(context);
	await signIn(page, '/blocks/b1');
	await page.getByRole('button', { name: 'Add training day' }).click();
	await expect(page).toHaveURL(/[?&]day=[0-9a-f-]{36}/);
});

test('email and password are changed from Settings', async ({ page, context }) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await signIn(page, '/settings');
	await page.getByLabel('New password').fill('another-password');
	await page.getByLabel('Current password, to change password').fill('test-password');
	await page.getByRole('button', { name: 'Change password' }).click();
	await expect(page.getByText('Password changed.')).toBeVisible();
	await page.getByLabel('New email').fill('anna@new.example.com');
	await page.getByLabel('Current password, to change email').fill('test-password');
	await page.getByRole('button', { name: 'Change email' }).click();
	await expect(page.getByText('Open the link sent to anna@new.example.com')).toBeVisible();
	expect(fake.posted).toMatchObject([
		{ password: 'another-password' },
		{ email: 'anna@new.example.com' }
	]);
});

test('an account is deleted with its videos', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.files.add(`${ATHLETE}/clip`);
	await fake.attach(context);
	await signIn(page, '/settings');
	await page.getByRole('button', { name: 'Delete account' }).click();
	await page.getByLabel('Your password').fill('test-password');
	await page.getByRole('button', { name: 'Delete for good' }).click();
	await expect(page.getByText('Your account and its data were deleted.')).toBeVisible();
	expect(fake.files.size).toBe(0);
	expect(fake.rows('profiles')).toHaveLength(0);
});

test('the privacy notice is readable before signing up', async ({ page, context }) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await page.goto('/');
	await page.getByRole('button', { name: 'Create an account' }).click();
	const opened = context.waitForEvent('page');
	await page.getByRole('link', { name: 'privacy notice' }).click();
	await expect((await opened).getByRole('heading', { name: 'Privacy notice' })).toBeVisible();
});

test('the check-in stays open when its day is finished', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('programs', programForToday());
	await fake.attach(context);
	await signIn(page, '/blocks');
	await page.getByRole('button', { name: /^Check-in for Squat day/ }).click();
	const sheet = page.getByRole('dialog', { name: 'Squat day' });
	await sheet.getByRole('button', { name: 'Skip remaining exercises' }).click();
	await page.getByRole('button', { name: 'Skip and finish' }).click();
	await expect(page.getByRole('heading', { name: 'Completed days' })).toBeVisible();
	await expect(sheet.getByText('Completed')).toBeVisible();
});

test('an old program link leads to its block, under the program name', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	const program = programForToday();
	program.blocks[0].name = 'Block 1';
	fake.add('programs', program);
	await fake.attach(context);
	await signIn(page, '/programs/p1');
	await expect(page).toHaveURL(/\/blocks\/b1$/);
	await expect(page.getByRole('heading', { level: 1, name: /Meet prep/ })).toBeAttached();
	await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').click();
	await expect(page).toHaveURL(/\/blocks\/overview$/);
	await page.goto('/programs');
	await expect(page).toHaveURL(/\/blocks\/overview$/);
	// Reading an old row is not a reason to write it.
	expect(fake.rows('programs')[0].data).toEqual(program);
});

test('the current block stays on screen while its start date is moved', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	fake.rows('profiles')[0].is_coach = true;
	fake.rows('athletes')[0].profile_id = '33333333-3333-3333-3333-333333333333';
	const program = programForToday();
	const next = { ...program.blocks[0], id: 'b2', name: 'Later', startDate: '2099-01-05' };
	program.blocks.push({ ...next, weeks: [{ id: 'w2', days: [] }] });
	fake.add('programs', program);
	await fake.attach(context);
	await signIn(page, '/blocks');
	await page.getByRole('button', { name: 'Edit block' }).click();
	await page.getByLabel('Block starts').fill('2100-01-04');
	await page.getByLabel('Block starts').blur();
	await expect(page.getByLabel('Block name')).toHaveValue('Base');
});

test('the Training tab leads to the list of blocks and stays marked inside one', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	fake.add('programs', programForToday());
	await fake.attach(context);
	await page.setViewportSize({ width: 375, height: 812 });
	await signIn(page, '/');
	const tab = page
		.getByRole('navigation', { name: 'Tabs' })
		.getByRole('link', { name: 'Training' });
	await tab.click();
	await expect(page).toHaveURL(/\/blocks\/overview$/);
	await expect(tab).toHaveAttribute('aria-current', 'page');
	await page.goto('/blocks/b1');
	await expect(tab).toHaveAttribute('aria-current', 'page');
});

test('a video comment is only deleted after confirming', async ({ page, context }) => {
	const fake = fakeSupabase();
	const set = {
		id: 's1',
		type: 'working',
		targetReps: 5,
		targetWeight: 80,
		targetRpe: null,
		weight: 80,
		reps: 5,
		rpe: 7,
		status: 'done',
		video: { id: 'v1', name: 'set.mp4', size: 1000, addedAt: 0 }
	};
	fake.add('sessions', {
		id: 'w1',
		dayId: null,
		name: 'Squat day',
		week: 'Week 1',
		date: '2026-01-05',
		status: 'completed',
		startedAt: null,
		durationMin: 60,
		notes: '',
		exercises: [
			{
				id: 'e1',
				exerciseId: 'comp-squat',
				restSec: 180,
				tempo: '',
				coachNotes: '',
				notes: '',
				sets: [set]
			}
		]
	});
	fake.add('comments', {
		id: 'c1',
		videoId: 'v1',
		author: 'coach',
		text: 'Brace before you unrack',
		createdAt: Date.UTC(2026, 0, 6)
	});
	await fake.attach(context);
	await signIn(page, '/sessions/w1');
	await page.getByRole('button', { name: /^Watch video/ }).click();

	const remove = page.getByRole('button', { name: /^Delete comment:/ });
	const ask = page.getByRole('dialog', { name: 'Delete this comment?' });
	await remove.click();
	await expect(ask).toContainText('Brace before you unrack');
	await ask.getByRole('button', { name: 'Cancel' }).click();
	await expect(ask).toBeHidden();
	await remove.click();
	await page.keyboard.press('Escape');
	await expect(ask).toBeHidden();
	// Neither way out closes the video underneath, or deletes anything.
	await expect(remove).toBeVisible();
	expect(fake.rows('comments')).toHaveLength(1);

	await remove.click();
	await ask.getByRole('button', { name: 'Delete comment' }).click();
	await expect(page.getByText('No comments yet.')).toBeVisible();
	await expect.poll(() => fake.rows('comments').length).toBe(0);
});

test('an athlete with nothing planned and no coach is told to open the invite link', async ({
	page,
	context
}) => {
	const fake = fakeSupabase();
	await fake.attach(context);
	await signIn(page, '/blocks');
	const next = page.getByText('Open the invite link your coach sends you.');
	for (const path of ['/blocks', '/blocks/overview', '/', '/calendar']) {
		await page.goto(path);
		await expect(next, path).toBeVisible();
	}
});

test('a connected athlete with nothing planned is told to wait', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.coached();
	await fake.attach(context);
	await signIn(page, '/blocks');
	await expect(page.getByText('You are connected to your coach.')).toBeVisible();
});

/** A finger dragged down the page, as the browser itself would report it. */
async function dragDown(page: Page, by = 250) {
	const cdp = await page.context().newCDPSession(page);
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
		cdp.send('Input.dispatchTouchEvent', {
			type,
			touchPoints: y === undefined ? [] : [{ x: 200, y }]
		});
	await touch('touchStart', 200);
	for (let step = 1; step <= 10; step++) await touch('touchMove', 200 + (by * step) / 10);
	await touch('touchEnd');
}

test.describe('pulling down on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('brings in what was changed elsewhere', async ({ page, context }) => {
		const fake = fakeSupabase();
		fake.add('programs', programForToday());
		await fake.attach(context);
		await signIn(page, '/blocks');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

		// As the coach would, from another device.
		const added = structuredClone(programForToday());
		added.blocks[0].name = 'Peaking block';
		Object.assign(fake.rows('programs')[0], { data: added, revision: 1000 });
		await expect(page.getByText('Peaking block')).toHaveCount(0);

		// Too short a pull reads nothing.
		await dragDown(page, 60);
		await page.waitForTimeout(800);
		await expect(page.getByText('Peaking block')).toHaveCount(0);

		await dragDown(page);
		await expect(page.getByText('Peaking block').first()).toBeVisible();
	});

	test('works on the other pages too', async ({ page, context }) => {
		const fake = fakeSupabase();
		await fake.attach(context);
		await signIn(page, '/records');
		await expect(page.getByRole('button', { name: 'Add record' })).toBeVisible();
		// A copy: the fake hands out the object itself, which a test may then change.
		fake.add('records', { ...record, weight: 135 });
		await expect(page.getByText('135 kg')).toHaveCount(0);
		await dragDown(page);
		await expect(page.getByText('135 kg').first()).toBeVisible();
	});

	test('says so when nothing can be reached', async ({ page, context }) => {
		const fake = fakeSupabase();
		fake.add('programs', programForToday());
		await fake.attach(context);
		await signIn(page, '/blocks');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await context.route('http://supabase.test/**', (route) => route.abort('internetdisconnected'));
		await dragDown(page);
		await expect(page.getByText('Could not refresh. Check your connection.')).toBeVisible({
			// A failed read is retried, with a growing wait, before it is given up.
			timeout: 15_000
		});
	});
});
