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
  const headers = (raw[0] as unknown[]).map((h) => String(h ?? '').trim());
  if (headers.every((h) => h === '')) throw new Error('Header kolom kosong.');
  const dataRows = raw
    .slice(1)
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
