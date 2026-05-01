// Supabase client (server-side).
//
// We use the SERVICE ROLE key here — it bypasses Row Level Security and is
// trusted to do anything in the project. Never expose it to the browser. Only
// this file (and code it transitively imports) should touch it.
//
// The client is initialized lazily so the server can boot even when the env
// vars are missing — but any level-store operation will throw with a clear
// message until they're set.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabase(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your environment (.env locally, Render env vars in production).",
    );
  }
  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
