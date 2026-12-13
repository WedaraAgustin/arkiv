import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Client admin (service key, bypass RLS). SERVER-ONLY:
 * hanya boleh diimpor dari app/api/* dan lib/auth.ts.
 * Jangan pernah impor file ini dari komponen client.
 */
let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('lib/supabase-admin.ts tidak boleh dipakai di browser.');
  }
  if (adminClient) return adminClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Konfigurasi Supabase server belum lengkap: NEXT_PUBLIC_SUPABASE_URL dan ' +
      'SUPABASE_SERVICE_KEY wajib diisi (lihat .env.example).',
    );
  }
  adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}
