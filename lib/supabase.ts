import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Client browser (anon key). Hanya untuk Supabase Auth di sisi client.
 * Service key TIDAK ada di file ini; lihat lib/supabase-admin.ts (server-only).
 */
let browserClient: SupabaseClient | null = null;

export function getBrowserSupabase(): SupabaseClient {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Konfigurasi Supabase belum lengkap: NEXT_PUBLIC_SUPABASE_URL dan ' +
      'NEXT_PUBLIC_SUPABASE_ANON_KEY wajib diisi (lihat .env.example).',
    );
  }
  browserClient = createClient(url, anonKey);
  return browserClient;
}
