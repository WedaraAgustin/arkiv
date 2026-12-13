import { NextRequest, NextResponse } from 'next/server';
import { requireUser, jsonError } from '@/lib/auth';
import { readSheet, MAX_FILE_BYTES } from '@/lib/excel';
import { guessRole } from '@/lib/parse';
import { analyzeRows } from '@/lib/upload-check';
import { fetchExistingDocKeys } from '@/lib/db-keys';
import type { ColumnInfo, ImportRole, ParsedRow, UploadIssue, UploadPreview } from '@/lib/types';

const ROLES: ImportRole[] = [
  'nama', 'kapal', 'jabatan', 'nik', 'jenis',
  'nomor', 'penerbit', 'terbit', 'berlaku', 'ket',
];

/**
 * Preview impor: baca nama kolom, tebak/terima mapping, lalu periksa
 * setiap baris (tanggal, kosong, duplikat dalam file, duplikat di
 * database) SEBELUM ada yang disimpan. Client boleh mengirim ulang
 * dengan field `mapping` (JSON kolom->role) setelah user mengubah
 * pemetaan, supaya hasil pemeriksaan ikut berubah.
 */
export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  let formData: FormData;
  try { formData = await req.formData(); } catch {
    return jsonError('Form upload tidak valid.', 400);
  }
  const file = formData.get('file');
  if (!(file instanceof File)) return jsonError('File tidak ditemukan.', 400);
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return jsonError('Hanya file .xlsx yang diterima.', 400);
  }
  if (file.size === 0) return jsonError('File kosong.', 400);
  if (file.size > MAX_FILE_BYTES) {
    return jsonError('File terlalu besar. Maksimum 5 MB.', 413);
  }

  let headers: string[];
  let dataRows: unknown[][];
  try {
    ({ headers, dataRows } = readSheet(Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : 'Gagal membaca file.', 400);
  }

  const columns: ColumnInfo[] = headers.map((name, ci) => {
    const samples = dataRows.slice(0, 20).map((row) => row[ci] ?? null);
    const empty_count = dataRows.filter(
      (row) => row[ci] === null || row[ci] === undefined ||
        (typeof row[ci] === 'string' && (row[ci] as string).trim() === ''),
    ).length;
    return {
      name,
      sample: samples as (string | number | null)[],
      empty_count,
      guessed_role: guessRole(name, samples) as ImportRole | null,
    };
  });

  // Mapping: dari client bila dikirim (setelah user mengubah pemetaan),
  // selain itu tebakan dari nama kolom. Satu role hanya untuk satu kolom.
  const mapping: Record<string, string> = {};
  const roleToCol: Partial<Record<ImportRole, string>> = {};
  const mappingRaw = formData.get('mapping');
  if (typeof mappingRaw === 'string' && mappingRaw.trim() !== '') {
    let parsed: unknown;
    try { parsed = JSON.parse(mappingRaw); } catch {
      return jsonError('Mapping kolom tidak valid.', 400);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonError('Mapping kolom tidak valid.', 400);
    }
    for (const [col, role] of Object.entries(parsed as Record<string, unknown>)) {
      if (role === '' || role === null || role === undefined) continue;
      if (typeof role !== 'string' || !ROLES.includes(role as ImportRole)) {
        return jsonError(`Role mapping tidak dikenal: ${String(role)}`, 400);
      }
      if (!headers.includes(col)) {
        return jsonError(`Kolom mapping "${col}" tidak ada di file.`, 400);
      }
      if (roleToCol[role as ImportRole]) {
        return jsonError(`Role "${role}" dipetakan ke lebih dari satu kolom.`, 400);
      }
      mapping[col] = role;
      roleToCol[role as ImportRole] = col;
    }
  } else {
    for (const col of columns) {
      if (col.guessed_role && !roleToCol[col.guessed_role]) {
        mapping[col.name] = col.guessed_role;
        roleToCol[col.guessed_role] = col.name;
      }
    }
  }

  const issues: UploadIssue[] = [];
  if (!roleToCol.nama) {
    issues.push({
      type: 'missing_name', row: 0, col: '',
      message: 'Tidak ada kolom nama crew terpetakan. Petakan secara manual.',
    });
  }
  if (!roleToCol.jenis) {
    issues.push({
      type: 'missing_jenis', row: 0, col: '',
      message: 'Tidak ada kolom jenis dokumen terpetakan. Petakan secara manual.',
    });
  }
  if (!roleToCol.berlaku) {
    issues.push({
      type: 'missing_date', row: 0, col: '',
      message: 'Tidak ada kolom tanggal berlaku terpetakan. Petakan secara manual.',
    });
  }

  // Pemeriksaan per baris + duplikat terhadap database (server-side).
  let existingKeys = new Set<string>();
  try {
    existingKeys = await fetchExistingDocKeys();
  } catch (e) {
    return jsonError(
      `Gagal memeriksa duplikat di database: ${e instanceof Error ? e.message : 'error'}`,
      500,
    );
  }
  const checked = analyzeRows({ headers, dataRows, roleToCol, existingKeys });
  issues.push(...checked.issues);

  const preview_rows: ParsedRow[] = dataRows.slice(0, 20).map((row) =>
    Object.fromEntries(
      headers.map((h, ci) => [h, row[ci] as string | number | null]),
    ),
  );

  const result: UploadPreview = {
    columns,
    issues,
    issues_truncated: checked.issuesTruncated,
    preview_rows,
    total_rows: dataRows.length,
    mapping,
    summary: checked.summary,
  };
  return NextResponse.json(result);
}
