import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { requireUser, jsonError } from '@/lib/auth';
import { readSheet, MAX_FILE_BYTES } from '@/lib/excel';
import { analyzeRows } from '@/lib/upload-check';
import { fetchExistingDocKeys } from '@/lib/db-keys';
import type { ImportRole } from '@/lib/types';

const ROLES: ImportRole[] = [
  'nama', 'kapal', 'jabatan', 'nik', 'jenis',
  'nomor', 'penerbit', 'terbit', 'berlaku', 'ket',
];
const MAX_B64_CHARS = Math.ceil(MAX_FILE_BYTES / 3) * 4 + 4;

type Entry = import('@/lib/upload-check').CheckedEntry;

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  let body: unknown;
  try { body = await req.json(); } catch {
    return jsonError('Body JSON tidak valid.', 400);
  }
  if (!body || typeof body !== 'object') return jsonError('Body tidak valid.', 400);
  const { file_b64, mapping, mode } = body as Record<string, unknown>;

  if (mode !== 'append' && mode !== 'replace') {
    return jsonError('mode harus "append" atau "replace".', 400);
  }
  if (typeof file_b64 !== 'string' || file_b64.length === 0) {
    return jsonError('file_b64 wajib diisi.', 400);
  }
  if (file_b64.length > MAX_B64_CHARS) {
    return jsonError('File terlalu besar. Maksimum 5 MB.', 413);
  }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    return jsonError('mapping kolom wajib diisi.', 400);
  }
  const roleToCol: Partial<Record<ImportRole, string>> = {};
  for (const [col, role] of Object.entries(mapping as Record<string, unknown>)) {
    if (role === '' || role === null || role === undefined) continue;
    if (typeof role !== 'string' || !ROLES.includes(role as ImportRole)) {
      return jsonError(`Role mapping tidak dikenal: ${String(role)}`, 400);
    }
    if (roleToCol[role as ImportRole]) {
      return jsonError(`Role "${role}" dipetakan ke lebih dari satu kolom.`, 400);
    }
    roleToCol[role as ImportRole] = col;
  }
  if (!roleToCol.nama) return jsonError('Kolom nama crew wajib dipetakan.', 400);
  if (!roleToCol.jenis) return jsonError('Kolom jenis dokumen wajib dipetakan.', 400);
  if (!roleToCol.berlaku) return jsonError('Kolom tanggal berlaku wajib dipetakan.', 400);

  const buffer = Buffer.from(file_b64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_FILE_BYTES) {
    return jsonError('File terlalu besar. Maksimum 5 MB.', 413);
  }

  let headers: string[];
  let dataRows: unknown[][];
  try {
    ({ headers, dataRows } = readSheet(buffer));
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : 'Gagal membaca file.', 400);
  }
  for (const col of Object.values(roleToCol)) {
    if (!headers.includes(col)) {
      return jsonError(`Kolom mapping "${col}" tidak ada di file.`, 400);
    }
  }

  // Periksa SEMUA baris dulu sebelum menyentuh database, dengan logika
  // yang sama persis dengan preview: tanggal invalid, kolom penting
  // kosong (nama/jenis/berlaku), dan duplikat dalam file dilewati +
  // dilaporkan. Duplikat terhadap database dilewati pada mode tambah;
  // pada mode ganti data lama memang akan digantikan data baru ini.
  let existingKeys: Set<string>;
  try {
    existingKeys = await fetchExistingDocKeys();
  } catch (e) {
    return jsonError(
      `Gagal memeriksa duplikat di database: ${e instanceof Error ? e.message : 'error'}`,
      500,
    );
  }
  const checked = analyzeRows({ headers, dataRows, roleToCol, existingKeys });
  const skipped = [...checked.skipped];
  let entries = checked.entries;
  if (mode === 'append') {
    const kept: Entry[] = [];
    for (const e of entries) {
      if (e.duplicateInDb) {
        skipped.push({ row: e.row, reason: 'Sudah ada di database (nama + jenis + nomor sama)' });
      } else {
        kept.push(e);
      }
    }
    entries = kept;
  }
  skipped.sort((a, b) => a.row - b.row);

  if (entries.length === 0) {
    if (mode === 'replace') {
      // Jangan hapus apa pun kalau tidak ada baris valid.
      return NextResponse.json(
        {
          error: 'Tidak ada baris valid untuk diimpor. Data lama tidak diubah.',
          inserted: 0, skipped, summary: checked.summary,
        },
        { status: 400 },
      );
    }
    // Mode tambah: tidak ada yang disimpan, laporkan apa adanya.
    return NextResponse.json({
      inserted: 0, skipped, summary: checked.summary,
    });
  }

  const admin = getSupabaseAdmin();

  // Ambil data existing (paralel) untuk reuse ships/crew + id dokumen lama.
  const [shipsRes, crewRes, oldDocsRes] = await Promise.all([
    admin.from('ships').select('id, name').limit(1000),
    admin.from('crew').select('id, ship_id, name, jabatan, nik').limit(10000),
    mode === 'replace'
      ? admin.from('documents').select('id').limit(100000)
      : Promise.resolve({ data: [] as { id: string }[], error: null }),
  ]);
  if (shipsRes.error) return jsonError(shipsRes.error.message, 500);
  if (crewRes.error) return jsonError(crewRes.error.message, 500);
  if (oldDocsRes.error) return jsonError(oldDocsRes.error.message, 500);
  const oldDocIds = (oldDocsRes.data ?? []).map((d) => d.id);

  // Ships: reuse berdasarkan nama (case-insensitive), buat yang belum ada.
  const shipByName = new Map<string, string>();
  for (const s of shipsRes.data ?? []) shipByName.set(s.name.trim().toLowerCase(), s.id);
  const missingShips = Array.from(
    new Set(entries.map((e) => e.kapal).filter((n) => !shipByName.has(n.toLowerCase()))),
  );
  if (missingShips.length > 0) {
    const { data, error } = await admin
      .from('ships')
      .insert(missingShips.map((name) => ({ name })))
      .select('id, name');
    if (error) return jsonError(error.message, 500);
    for (const s of data ?? []) shipByName.set(s.name.trim().toLowerCase(), s.id);
  }

  // Crew: reuse per kapal berdasarkan nama, buat yang belum ada.
  const crewByKey = new Map<string, { id: string; jabatan: string | null; nik: string | null }>();
  for (const c of crewRes.data ?? []) {
    crewByKey.set(`${c.ship_id}|${c.name.trim().toLowerCase()}`, c);
  }
  const crewKey = (e: Entry) =>
    `${shipByName.get(e.kapal.toLowerCase())}|${e.nama.toLowerCase()}`;
  const missingCrew = new Map<string, Entry>();
  for (const e of entries) {
    const key = crewKey(e);
    if (!crewByKey.has(key) && !missingCrew.has(key)) missingCrew.set(key, e);
  }
  if (missingCrew.size > 0) {
    const rows = Array.from(missingCrew.values()).map((e) => ({
      ship_id: shipByName.get(e.kapal.toLowerCase()) as string,
      name: e.nama,
      jabatan: e.jabatan,
      nik: e.nik,
    }));
    for (const part of chunks(rows, 500)) {
      const { data, error } = await admin
        .from('crew')
        .insert(part)
        .select('id, ship_id, name, jabatan, nik');
      if (error) return jsonError(error.message, 500);
      for (const c of data ?? []) {
        crewByKey.set(`${c.ship_id}|${c.name.trim().toLowerCase()}`, c);
      }
    }
  }

  // Lengkapi jabatan/nik crew lama yang masih kosong (best effort).
  const crewUpdates: Promise<unknown>[] = [];
  for (const e of entries) {
    const crew = crewByKey.get(crewKey(e));
    if (!crew) continue;
    const patch: Record<string, string> = {};
    if (!crew.jabatan && e.jabatan) patch.jabatan = e.jabatan;
    if (!crew.nik && e.nik) patch.nik = e.nik;
    if (Object.keys(patch).length > 0) {
      Object.assign(crew, patch);
      crewUpdates.push(
        Promise.resolve(admin.from('crew').update(patch).eq('id', crew.id)),
      );
    }
  }
  if (crewUpdates.length > 0) await Promise.all(crewUpdates);

  // Insert dokumen baru DULU. Data lama baru dihapus setelah insert sukses,
  // jadi kegagalan insert tidak pernah mengosongkan tabel.
  const docRows = entries.map((e) => ({
    crew_id: (crewByKey.get(crewKey(e)) as { id: string }).id,
    jenis: e.jenis,
    nomor: e.nomor,
    penerbit: e.penerbit,
    terbit: e.terbit,
    berlaku: e.berlaku,
    ket: e.ket,
    sumber: 'excel',
  }));

  const insertedIds: string[] = [];
  for (const part of chunks(docRows, 500)) {
    const { data, error } = await admin.from('documents').insert(part).select('id');
    if (error) {
      // Rollback best-effort: hapus batch baru yang sudah masuk, data lama utuh.
      for (const ids of chunks(insertedIds, 500)) {
        await admin.from('documents').delete().in('id', ids);
      }
      return jsonError(`Impor gagal, data lama tidak diubah: ${error.message}`, 500);
    }
    for (const d of data ?? []) insertedIds.push(d.id);
  }

  let warning: string | null = null;
  if (mode === 'replace' && oldDocIds.length > 0) {
    for (const ids of chunks(oldDocIds, 500)) {
      const { error } = await admin.from('documents').delete().in('id', ids);
      if (error) {
        warning =
          'Data baru tersimpan, tetapi sebagian data lama gagal dihapus: ' + error.message;
        break;
      }
    }
  }

  return NextResponse.json({
    inserted: insertedIds.length,
    skipped,
    summary: checked.summary,
    ...(warning ? { warning } : {}),
  });
}
