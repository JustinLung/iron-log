import { defineConfig, devices } from '@playwright/test';

/** Signed-in screens in the installed Chrome, against the fake in e2e/fake-supabase.ts. */
export default defineConfig({
	testDir: 'e2e',
	use: {
		...devices['Desktop Chrome'],
		channel: 'chrome',
		baseURL: 'http://localhost:5190',
		// Requests a service worker makes cannot be answered by the test.
		serviceWorkers: 'block',
		trace: 'retain-on-failure'
	},
	webServer: {
		command:
			'pnpm exec vite build && pnpm exec vite preview --port 5190 --strictPort --bypass-lock',
		url: 'http://localhost:5190',
		timeout: 120_000,
		// Never a real project: these win over .env.
		env: {
			PUBLIC_SUPABASE_URL: 'http://supabase.test',
			PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key'
		}
	}
});
