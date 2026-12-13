import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { requireUser, jsonError, UUID_RE } from '@/lib/auth';

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t === '' ? null : t;
}

async function readBody(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;
  const { data, error } = await getSupabaseAdmin()
    .from('ships')
    .select('*')
    .order('name')
    .limit(500);
  if (error) return jsonError(error.message, 500);
  return NextResponse.json(data ?? []);
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;
  const body = await readBody(req);
  if (!body) return jsonError('Body JSON tidak valid.', 400);
  const name = cleanText(body.name, 120);
  if (!name) return jsonError('Nama kapal wajib diisi.', 400);
  const { data, error } = await getSupabaseAdmin()
    .from('ships')
    .insert({ name, flag: cleanText(body.flag, 60), type: cleanText(body.type, 60) })
    .select()
    .single();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json(data, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;
  const body = await readBody(req);
  if (!body) return jsonError('Body JSON tidak valid.', 400);
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) {
    return jsonError('id kapal tidak valid.', 400);
  }
  const name = cleanText(body.name, 120);
  if (!name) return jsonError('Nama kapal wajib diisi.', 400);
  const { data, error } = await getSupabaseAdmin()
    .from('ships')
    .update({ name, flag: cleanText(body.flag, 60), type: cleanText(body.type, 60) })
    .eq('id', body.id)
    .select()
    .single();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;
  const body = await readBody(req);
  if (!body || typeof body.id !== 'string' || !UUID_RE.test(body.id)) {
    return jsonError('id kapal tidak valid.', 400);
  }
  // FK cascade: crew dan dokumen kapal ini ikut terhapus.
  const { data, error } = await getSupabaseAdmin()
    .from('ships')
    .delete()
    .eq('id', body.id)
    .select('id');
  if (error) return jsonError(error.message, 500);
  if (!data || data.length === 0) return jsonError('Kapal tidak ditemukan.', 404);
  return NextResponse.json({ ok: true });
}
