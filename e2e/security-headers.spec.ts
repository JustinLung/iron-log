import { expect, test } from '@playwright/test';
import { fakeSupabase, USER } from './fake-supabase';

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
const pages = [
	'/',
	'/records',
	'/calendar',
	'/sessions',
	'/blocks',
	'/blocks/overview',
	'/analytics',
	'/competitions',
	'/exercises',
	'/athletes',
	'/profile',
	'/settings',
	'/privacy'
];

test('the app runs under its content security policy', async ({ page, context }) => {
	const fake = fakeSupabase();
	fake.add('records', record);
	fake.coached();
	await fake.attach(context);
	const blocked: string[] = [];
	await context.exposeFunction('reportViolation', (violation: string) => blocked.push(violation));
	await context.addInitScript(() => {
		document.addEventListener('securitypolicyviolation', (e) => {
			const report = (window as unknown as { reportViolation: (v: string) => void })
				.reportViolation;
			report(`${e.effectiveDirective} ${e.blockedURI} on ${location.pathname}`);
		});
	});

	const response = await page.goto('/records');
	const policy = response!.headers()['content-security-policy'];
	expect(policy).toContain("frame-ancestors 'none'");
	expect(policy).toContain("connect-src 'self' http://supabase.test;");
	await page.getByLabel('Email').fill(USER.email);
	await page.getByLabel('Password').fill('test-password');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();

	await page.locator('input[type=file]').setInputFiles(clip);
	await page.getByRole('button', { name: /^Watch video/ }).click();
	await expect(page.locator('video')).toHaveAttribute('src', /supabase\.test/);

	for (const path of pages) {
		await page.goto(path);
		await expect(page.getByRole('main')).toBeVisible();
		await page.waitForLoadState('networkidle');
	}
	expect(blocked).toEqual([]);

	// The converter for large videos starts its workers this way.
	await page.evaluate(
		() =>
			new Promise((resolve, reject) => {
				const url = URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' }));
				const worker = new Worker(url);
				worker.onmessage = resolve;
				worker.onerror = reject;
			})
	);

	// Proof that the policy is enforced, not only sent.
	await page.evaluate(() => {
		const script = document.createElement('script');
		script.textContent = 'window.injected = true';
		document.body.append(script);
		void fetch('https://elsewhere.test/').catch(() => {});
	});
	await expect.poll(() => blocked.length).toBe(2);
	expect(await page.evaluate(() => 'injected' in window)).toBe(false);
});
