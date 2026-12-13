import { getSupabaseAdmin } from './supabase-admin';
import { duplicateKey } from './upload-check';

/**
 * Kunci duplikasi (nama+jenis+nomor) semua dokumen yang sudah ada di
 * database, untuk pemeriksaan duplikat saat preview/confirm impor.
 * Dibaca per 1.000 baris supaya tidak kena batas default PostgREST.
 */
export async function fetchExistingDocKeys(): Promise<Set<string>> {
  const admin = getSupabaseAdmin();
  const keys = new Set<string>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin
      .from('documents')
      .select('jenis, nomor, crew:crew_id!inner(name)')
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as {
      jenis: string;
      nomor: string | null;
      crew: { name: string } | null;
    }[];
    for (const r of rows) {
      if (r.crew?.name) keys.add(duplicateKey(r.crew.name, r.jenis, r.nomor));
    }
    if (rows.length < pageSize) break;
  }
  return keys;
}
