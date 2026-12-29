import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY } from '$app/env/public';

export const supabaseUrl = PUBLIC_SUPABASE_URL ?? '';
export const supabaseKey = PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Null when no project is configured: the app is then the local prototype. */
export const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
