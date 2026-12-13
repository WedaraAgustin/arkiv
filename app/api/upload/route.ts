import { NextRequest, NextResponse } from 'next/server';
import { requireUser, jsonError } from '@/lib/auth';
import { readSheet, MAX_FILE_BYTES } from '@/lib/excel';
import { parseDate, guessRole } from '@/lib/parse';
import type { ColumnInfo, ImportRole, ParsedRow, UploadIssue, UploadPreview } from '@/lib/types';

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
      (row) => row[ci] === null || row[ci] === '',
    ).length;
    return {
      name,
      sample: samples as (string | number | null)[],
      empty_count,
      guessed_role: guessRole(name, samples) as ImportRole | null,
    };
  });

  // Satu role hanya untuk satu kolom (kolom pertama yang cocok menang).
  const mapping: Record<string, string> = {};
  const usedRoles = new Set<string>();
  for (const col of columns) {
    if (col.guessed_role && !usedRoles.has(col.guessed_role)) {
      mapping[col.name] = col.guessed_role;
      usedRoles.add(col.guessed_role);
    }
  }

  const issues: UploadIssue[] = [];
  if (!usedRoles.has('berlaku')) {
    issues.push({
      type: 'missing_date', row: 0, col: '',
      message: 'Tidak ada kolom tanggal berlaku terdeteksi. Petakan secara manual.',
    });
  }
  if (!usedRoles.has('nama')) {
    issues.push({
      type: 'missing_name', row: 0, col: '',
      message: 'Tidak ada kolom nama crew terdeteksi. Petakan secara manual.',
    });
  }

  const dateCols = columns.filter(
    (c) => mapping[c.name] === 'berlaku' || mapping[c.name] === 'terbit',
  );
  const berlakuCol = columns.find((c) => mapping[c.name] === 'berlaku');
  const namaCol = columns.find((c) => mapping[c.name] === 'nama');
  const keySet = new Set<string>();

  dataRows.forEach((row, ri) => {
    for (const col of dateCols) {
      const ci = headers.indexOf(col.name);
      const val = row[ci];
      if (val !== null && val !== '' && parseDate(val).invalid) {
        issues.push({
          type: 'invalid_date', row: ri + 2, col: col.name,
          message: `Baris ${ri + 2}, kolom "${col.name}": nilai "${val}" bukan tanggal valid`,
        });
      }
    }
    if (berlakuCol) {
      const ci = headers.indexOf(berlakuCol.name);
      if (row[ci] === null || row[ci] === '') {
        issues.push({
          type: 'empty_required', row: ri + 2, col: berlakuCol.name,
          message: `Baris ${ri + 2}: tanggal berlaku kosong`,
        });
      }
    }
    if (namaCol) {
      const ci = headers.indexOf(namaCol.name);
      if (row[ci] === null || String(row[ci]).trim() === '') {
        issues.push({
          type: 'empty_required', row: ri + 2, col: namaCol.name,
          message: `Baris ${ri + 2}: nama crew kosong`,
        });
      }
    }
    const key = row.map((v) => String(v ?? '')).join('|');
    if (keySet.has(key)) {
      issues.push({
        type: 'duplicate', row: ri + 2, col: '',
        message: `Baris ${ri + 2} identik dengan baris sebelumnya`,
      });
    }
    keySet.add(key);
  });

  const preview_rows: ParsedRow[] = dataRows.slice(0, 20).map((row) =>
    Object.fromEntries(
      headers.map((h, ci) => [h, row[ci] as string | number | null]),
    ),
  );

  const result: UploadPreview = {
    columns, issues, preview_rows, total_rows: dataRows.length, mapping,
  };
  return NextResponse.json(result);
}
