import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin } from './supabase-admin';

/**
 * Verifikasi session di SETIAP API route (route adalah endpoint publik;
 * guard di UI saja tidak cukup). Client mengirim access token Supabase Auth
 * sebagai Authorization: Bearer <token>.
 */
export async function requireUser(
  req: NextRequest,
): Promise<{ user: User } | { response: NextResponse }> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return {
      response: NextResponse.json(
        { error: 'Belum login. Silakan login dulu.' },
        { status: 401 },
      ),
    };
  }
  try {
    const { data, error } = await getSupabaseAdmin().auth.getUser(token);
    if (error || !data.user) {
      return {
        response: NextResponse.json(
          { error: 'Session tidak valid atau kedaluwarsa. Silakan login lagi.' },
          { status: 401 },
        ),
      };
    }
    return { user: data.user };
  } catch {
    return {
      response: NextResponse.json(
        { error: 'Gagal memverifikasi session.' },
        { status: 500 },
      ),
    };
  }
}

export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escape wildcard LIKE/ILIKE supaya % dan _ dari user dicari apa adanya. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => '\\' + c);
}
