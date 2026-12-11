import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { supabaseAdmin } from '@/lib/supabase';
import { parseDate } from '@/lib/parse';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { file_b64, mapping, mode } = body as {
    file_b64: string;
    mapping: Record<string, string>;
    mode: 'replace' | 'append';
  };

  const buffer = Buffer.from(file_b64, 'base64');
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const raw: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: false });
  const headers = (raw[0] as unknown[]).map(h => String(h ?? '').trim());
  const dataRows = raw.slice(1).filter(row => (row as unknown[]).some(c => c !== null && c !== ''));

  const skipped: { row: number; reason: string }[] = [];
  const toInsert: Record<string, unknown>[] = [];

  // Reverse mapping: role -> kolom
  const roleToCol: Record<string, string> = {};
  for (const [col, role] of Object.entries(mapping)) roleToCol[role] = col;

  dataRows.forEach((row, ri) => {
    const rowArr = row as unknown[];
    const get = (role: string) => {
      const col = roleToCol[role];
      if (!col) return null;
      const ci = headers.indexOf(col);
      return ci >= 0 ? rowArr[ci] : null;
    };

    const expiryRaw = get('tanggal_exp');
    if (!expiryRaw) { skipped.push({ row: ri + 2, reason: 'Tanggal kedaluwarsa kosong' }); return; }
    const { iso: expiryIso, invalid } = parseDate(expiryRaw);
    if (!expiryIso || invalid) { skipped.push({ row: ri + 2, reason: `Tanggal tidak valid: ${expiryRaw}` }); return; }

    const issuedRaw = get('tanggal_terbit');
    const { iso: issuedIso } = parseDate(issuedRaw);

    const docType = get('jenis') ?? get('doc_type') ?? '';
    const personName = get('nama') ?? get('person_name') ?? '';
    if (!personName) { skipped.push({ row: ri + 2, reason: 'Nama kosong' }); return; }

    toInsert.push({
      person_name: String(personName),
      doc_type: String(docType || '-'),
      doc_number: get('nomor') ? String(get('nomor')) : null,
      issue_date: issuedIso ?? null,
      expiry_date: expiryIso,
      notes: get('catatan') ? String(get('catatan')) : null,
    });
  });

  if (mode === 'replace') {
    const { error: delErr } = await supabaseAdmin.from('documents').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  let inserted = 0;
  if (toInsert.length > 0) {
    const { error: insErr } = await supabaseAdmin.from('documents').insert(toInsert);
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    inserted = toInsert.length;
  }

  return NextResponse.json({ inserted, skipped });
}
