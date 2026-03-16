import { createClient, SupabaseClient } from "@supabase/supabase-js";

let cachedClient: SupabaseClient | null | undefined;

function getSupabaseUrl(): string | undefined {
  const candidates = [process.env.SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_URL];
  return candidates.find((value) => typeof value === "string" && value.trim().length > 0);
}

function getServerKey(): string | undefined {
  const candidates = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_SECRET_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ];
  return candidates.find((value) => typeof value === "string" && value.trim().length > 0);
}

export function hasSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getServerKey());
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = getSupabaseUrl();
  const key = getServerKey();

  if (!url || !key) {
    cachedClient = null;
    return cachedClient;
  }

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  return cachedClient;
}
