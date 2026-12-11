import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { supabaseAdmin } from '@/lib/supabase';
import { parseDate, guessRole } from '@/lib/parse';
import { ColumnInfo, UploadIssue, UploadPreview, ParsedRow } from '@/lib/types';

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const raw: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: false });

  if (!raw || raw.length < 2) return NextResponse.json({ error: 'Sheet kosong atau hanya header' }, { status: 400 });

  const headers = (raw[0] as unknown[]).map(h => String(h ?? '').trim());
  const dataRows = raw.slice(1).filter(row => (row as unknown[]).some(c => c !== null && c !== ''));

  // Build column info
  const columns: ColumnInfo[] = headers.map((name, ci) => {
    const samples = dataRows.slice(0, 20).map(row => (row as unknown[])[ci] ?? null);
    const empty_count = dataRows.filter(row => (row as unknown[])[ci] === null || (row as unknown[])[ci] === '').length;
    const guessed_role = guessRole(name, samples) as ColumnInfo['guessed_role'];
    return { name, sample: samples as (string | number | null)[], empty_count, guessed_role };
  });

  // Build mapping
  const mapping: Record<string, string> = {};
  columns.forEach(col => { if (col.guessed_role) mapping[col.name] = col.guessed_role; });

  // Build issues
  const issues: UploadIssue[] = [];
  const expCols = columns.filter(c => c.guessed_role === 'tanggal_exp');
  if (expCols.length === 0) {
    issues.push({ type: 'missing_date', row: 0, col: '', message: 'Tidak ada kolom tanggal kedaluwarsa terdeteksi. Petakan secara manual.' });
  }

  const keySet = new Set<string>();
  dataRows.forEach((row, ri) => {
    const rowArr = row as unknown[];
    // Cek tanggal invalid
    headers.forEach((h, ci) => {
      const col = columns[ci];
      if (col.guessed_role === 'tanggal_exp' || col.guessed_role === 'tanggal_terbit') {
        const val = rowArr[ci];
        if (val !== null && val !== '') {
          const { invalid } = parseDate(val);
          if (invalid) issues.push({ type: 'invalid_date', row: ri + 2, col: h, message: `Baris ${ri + 2}, kolom "${h}": nilai "${val}" bukan tanggal valid` });
        }
      }
    });
    // Cek sel kosong di kolom tanggal exp
    expCols.forEach(ec => {
      const ci = headers.indexOf(ec.name);
      if (ci >= 0 && (rowArr[ci] === null || rowArr[ci] === '')) {
        issues.push({ type: 'empty_required', row: ri + 2, col: ec.name, message: `Baris ${ri + 2}: tanggal kedaluwarsa kosong` });
      }
    });
    // Duplikasi sederhana berdasarkan gabungan semua nilai
    const key = rowArr.map(v => String(v ?? '')).join('|');
    if (keySet.has(key)) issues.push({ type: 'duplicate', row: ri + 2, col: '', message: `Baris ${ri + 2} identik dengan baris sebelumnya` });
    keySet.add(key);
  });

  // Preview 20 baris
  const preview_rows: ParsedRow[] = dataRows.slice(0, 20).map(row =>
    Object.fromEntries(headers.map((h, ci) => [h, (row as unknown[])[ci] as string | number | null]))
  );

  const result: UploadPreview = { columns, issues, preview_rows, total_rows: dataRows.length, mapping };
  return NextResponse.json(result);
}
