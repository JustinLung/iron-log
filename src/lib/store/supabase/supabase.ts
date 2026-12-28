import { createClient } from '@supabase/supabase-js';
import { env } from '$env/dynamic/public';

export const supabaseUrl = env.PUBLIC_SUPABASE_URL ?? '';
export const supabaseKey = env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Null when no project is configured: the app is then the local prototype. */
export const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
