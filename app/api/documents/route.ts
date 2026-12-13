import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { requireUser, jsonError, UUID_RE, escapeLike } from '@/lib/auth';

const SELECT =
  '*, crew:crew_id!inner(id, ship_id, name, jabatan, nik, created_at, ' +
  'ships:ship_id(id, name, flag, type, created_at))';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim().slice(0, 100);
  const jenis = (searchParams.get('jenis') ?? '').trim();
  const shipId = (searchParams.get('ship_id') ?? '').trim();
  const limitRaw = Number(searchParams.get('limit') ?? 100);
  const offsetRaw = Number(searchParams.get('offset') ?? 0);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.floor(limitRaw), 1), 500)
    : 100;
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;
  if (shipId && !UUID_RE.test(shipId)) return jsonError('ship_id tidak valid.', 400);

  const admin = getSupabaseAdmin();
  let query = admin
    .from('documents')
    .select(SELECT, { count: 'exact' })
    .order('berlaku', { ascending: true })
    .range(offset, offset + limit - 1);

  if (jenis) query = query.eq('jenis', jenis);
  if (shipId) query = query.eq('crew.ship_id', shipId);

  if (q) {
    // Cari juga nama crew: ambil id crew yang cocok, lalu gabung dengan OR.
    const pattern = `%${escapeLike(q)}%`;
    const { data: crews, error: crewErr } = await admin
      .from('crew')
      .select('id')
      .ilike('name', pattern)
      .limit(500);
    if (crewErr) return jsonError(crewErr.message, 500);
    const quoted = '"' + pattern.replace(/"/g, '') + '"';
    const ors = [`nomor.ilike.${quoted}`, `jenis.ilike.${quoted}`];
    if (crews && crews.length > 0) {
      ors.push(`crew_id.in.(${crews.map((c) => c.id).join(',')})`);
    }
    query = query.or(ors.join(','));
  }

  const { data, error, count } = await query;
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ data: data ?? [], total: count ?? 0, limit, offset });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError('Body JSON tidak valid.', 400); }
  const id = (body as { id?: unknown })?.id;
  if (typeof id !== 'string' || !UUID_RE.test(id)) {
    return jsonError('id dokumen tidak valid.', 400);
  }
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) return jsonError(error.message, 500);
  if (!data || data.length === 0) return jsonError('Dokumen tidak ditemukan.', 404);
  return NextResponse.json({ ok: true });
}
