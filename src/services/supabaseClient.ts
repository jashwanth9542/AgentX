import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export const SUPABASE_URL = env?.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
export const SUPABASE_PUBLISHABLE_KEY =
  env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  env?.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
