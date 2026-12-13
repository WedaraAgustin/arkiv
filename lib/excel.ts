import * as XLSX from 'xlsx';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 5000;

export type SheetData = {
  headers: string[];
  dataRows: unknown[][];
};

/** Baca sheet pertama .xlsx dengan batas baris. Lempar Error berpesan jelas. */
export function readSheet(buffer: Buffer): SheetData {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new Error('File tidak bisa dibaca sebagai Excel (.xlsx).');
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('Sheet tidak ditemukan di file.');
  const raw: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1, defval: null, raw: false,
  });
  if (!raw || raw.length < 2) {
    throw new Error('Sheet kosong atau hanya berisi header.');
  }
  // Format master crewlist: header tidak di baris 1 (ada judul/kosong di atas),
  // satu baris kru berisi beberapa dokumen (sertifikat, buku pelaut, paspor).
  const master = readMasterCrewlist(ws, raw);
  if (master) return master;
  // Header boleh tidak di baris pertama: pakai baris pertama yang berisi teks.
  const headerIdx = raw.findIndex((row) =>
    (row as unknown[]).some((c) => String(c ?? '').trim() !== ''));
  if (headerIdx < 0) throw new Error('Header kolom kosong.');
  const headers = (raw[headerIdx] as unknown[]).map((h) => String(h ?? '').trim());
  const dataRows = raw
    .slice(headerIdx + 1)
    .filter((row) => (row as unknown[]).some((c) => c !== null && c !== ''));
  if (dataRows.length > MAX_ROWS) {
    throw new Error(
      `Terlalu banyak baris (${dataRows.length}). Maksimum ${MAX_ROWS} baris per impor.`,
    );
  }
  return { headers, dataRows };
}

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}


function normHeader(value: unknown): string {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function isoOf(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const p = (n: number) => (n < 10 ? '0' + n : String(n));
    return `${value.getFullYear()}-${p(value.getMonth() + 1)}-${p(value.getDate())}`;
  }
  return String(value ?? '').trim();
}

/**
 * Master crewlist (mis. MASTER DATABASE CREWLIST): header di baris mana pun
 * dalam 20 baris pertama berisi VESSEL + NAME, kolom dokumen melebar
 * (CERTIFICATE/CERTIFICATE VALIDITY, SEAMAN BOOK VALIDITY, PASSPORT VALIDITY).
 * Diubah jadi baris dokumen standar: 1 kru bisa jadi 3 dokumen.
 * Kapal diisi turun (fill-down) karena sel kapal sering merge/kosong.
 * Validitas UNLIMITED diteruskan apa adanya supaya preview menandainya
 * sebagai tanggal tidak valid (tidak dikarang jadi tanggal).
 */
function readMasterCrewlist(ws: XLSX.WorkSheet, raw: unknown[][]): SheetData | null {
  let headerIdx = -1;
  let col: Record<string, number> = {};
  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const map: Record<string, number> = {};
    (raw[i] as unknown[]).forEach((h, c) => {
      const n = normHeader(h);
      if (n) map[n] = c;
    });
    if ('VESSEL' in map && 'NAME' in map) { headerIdx = i; col = map; break; }
  }
  if (headerIdx < 0) return null;
  const hasDocs = 'CERTIFICATE' in col || 'PASSPORT VALIDITY' in col
    || 'SEAMAN BOOK VALIDITY' in col;
  if (!hasDocs) return null;

  const rawDates: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1, defval: null, raw: true,
  });
  const get = (row: unknown[], name: string) =>
    (name in col ? row[col[name]] : null);
  const text = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');

  const headers = ['Nama', 'Kapal', 'Jabatan', 'NIK', 'Jenis', 'Nomor',
    'Penerbit', 'Terbit', 'Berlaku', 'Ket'];
  const dataRows: unknown[][] = [];
  let vessel = '';
  for (let i = headerIdx + 1; i < raw.length; i++) {
    const row = raw[i] as unknown[];
    const dateRow = (rawDates[i] ?? []) as unknown[];
    const v = text(get(row, 'VESSEL'));
    if (v) vessel = v;
    const nama = text(get(row, 'NAME'));
    if (!nama) continue;
    const base = [nama, vessel, text(get(row, 'RANK')),
      text(get(row, 'NATIONAL IDENTITY NUMBER'))];
    const docs: Array<[string, string, string]> = [
      [text(get(row, 'CERTIFICATE')), text(get(row, 'CERTIFICATE NO.')),
        isoOf(get(dateRow, 'CERTIFICATE VALIDITY'))],
      [get(row, "NUMBER OF SEAMAN'S BOOK") ? 'Buku Pelaut' : '',
        text(get(row, "NUMBER OF SEAMAN'S BOOK")),
        isoOf(get(dateRow, 'SEAMAN BOOK VALIDITY'))],
      [get(row, 'PASSPORT NUMBER') ? 'Paspor' : '',
        text(get(row, 'PASSPORT NUMBER')),
        isoOf(get(dateRow, 'PASSPORT VALIDITY'))],
    ];
    for (const [jenis, nomor, berlaku] of docs) {
      if (!jenis && !nomor && !berlaku) continue;
      dataRows.push([...base, jenis, nomor, '', '', berlaku,
        text(get(row, 'REMARKS'))]);
    }
  }
  if (dataRows.length === 0) return null;
  if (dataRows.length > MAX_ROWS) {
    throw new Error(
      `Terlalu banyak baris (${dataRows.length}). Maksimum ${MAX_ROWS} baris per impor.`,
    );
  }
  return { headers, dataRows };
}
