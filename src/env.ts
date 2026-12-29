import { defineEnvVars } from '@sveltejs/kit/env';

/** All optional: without a project the app is the local prototype. */
const optional = { public: true, schema: (input: string | undefined) => input };

export const variables = defineEnvVars({
	PUBLIC_PRIVACY_CONTACT: optional,
	PUBLIC_SUPABASE_URL: optional,
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: optional
});
