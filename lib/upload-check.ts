// Pemeriksaan baris Excel sebelum disimpan (target user poin 2):
// format tanggal, data kosong di kolom penting, duplikasi dalam file,
// duplikasi terhadap database. Dipakai BERSAMA oleh preview (/api/upload)
// dan confirm (/api/confirm) supaya hasil preview tidak pernah beda
// dengan yang benar-benar disimpan. Murni (tanpa xlsx/database) agar
// bisa di-unit-test.
import { parseDate } from './parse';
import type { ImportRole, UploadIssue, UploadSummary } from './types';

export const DEFAULT_SHIP = 'Tanpa Kapal';
const MAX_ISSUES_RETURNED = 200;

export type CheckedEntry = {
  row: number;
  nama: string;
  kapal: string;
  jabatan: string | null;
  nik: string | null;
  jenis: string;
  nomor: string | null;
  penerbit: string | null;
  terbit: string | null;
  berlaku: string;
  ket: string | null;
  /** Kunci duplikasi nama+jenis+nomor (case-insensitive). */
  key: string;
  /** true bila kunci ini sudah ada di database. */
  duplicateInDb: boolean;
};

export type CheckResult = {
  /** Baris yang lolos pemeriksaan file (siap disimpan; duplikat DB ditandai). */
  entries: CheckedEntry[];
  issues: UploadIssue[];
  issuesTruncated: boolean;
  summary: UploadSummary;
  /** Baris yang dilewati + alasannya (untuk laporan hasil impor). */
  skipped: { row: number; reason: string }[];
};

export function cellTextOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Kunci duplikasi: nama + jenis + nomor, case-insensitive.
 *  "Passport" dan "Paspor" dianggap jenis yang sama. */
export function duplicateKey(
  nama: string,
  jenis: string,
  nomor: string | null | undefined,
): string {
  const jenisNorm = norm(jenis).replace(/passport/g, 'paspor');
  return [norm(nama), jenisNorm, norm(nomor ?? '')].join('|');
}

export function analyzeRows(args: {
  headers: string[];
  dataRows: unknown[][];
  /** role -> nama kolom di file */
  roleToCol: Partial<Record<ImportRole, string>>;
  /** Kunci duplicateKey() dokumen yang sudah ada di database. */
  existingKeys?: Set<string>;
}): CheckResult {
  const { headers, dataRows, roleToCol } = args;
  const existingKeys = args.existingKeys ?? new Set<string>();

  const issues: UploadIssue[] = [];
  const skipped: { row: number; reason: string }[] = [];
  const entries: CheckedEntry[] = [];
  const seenInFile = new Map<string, number>();

  let invalidDateRows = 0;
  let emptyRows = 0;
  let duplicateFileRows = 0;
  let duplicateDbRows = 0;

  dataRows.forEach((row, ri) => {
    const rowNum = ri + 2; // baris 1 = header
    const get = (role: ImportRole): unknown => {
      const col = roleToCol[role];
      if (!col) return null;
      const ci = headers.indexOf(col);
      return ci >= 0 ? row[ci] : null;
    };
    const colOf = (role: ImportRole): string => roleToCol[role] ?? '';

    const nama = cellTextOf(get('nama'));
    const jenis = cellTextOf(get('jenis'));
    const berlakuRaw = get('berlaku');
    const terbitRaw = get('terbit');

    const rowIssues: UploadIssue[] = [];
    let hasEmpty = false;
    let hasInvalidDate = false;

    // Kolom penting kosong: nama, jenis, berlaku.
    if (!nama) {
      hasEmpty = true;
      rowIssues.push({
        type: 'empty_required', row: rowNum, col: colOf('nama'),
        message: `Baris ${rowNum}: nama crew kosong`,
      });
    }
    if (!jenis) {
      hasEmpty = true;
      rowIssues.push({
        type: 'empty_required', row: rowNum, col: colOf('jenis'),
        message: `Baris ${rowNum}: jenis dokumen kosong`,
      });
    }
    const berlakuEmpty =
      berlakuRaw === null || berlakuRaw === undefined ||
      (typeof berlakuRaw === 'string' && berlakuRaw.trim() === '');
    if (berlakuEmpty) {
      hasEmpty = true;
      rowIssues.push({
        type: 'empty_required', row: rowNum, col: colOf('berlaku'),
        message: `Baris ${rowNum}: tanggal berlaku kosong`,
      });
    }

    // Format tanggal: berlaku wajib valid, terbit bila diisi wajib valid.
    const berlaku = berlakuEmpty ? { iso: null, invalid: false } : parseDate(berlakuRaw);
    if (!berlakuEmpty && (!berlaku.iso || berlaku.invalid)) {
      hasInvalidDate = true;
      rowIssues.push({
        type: 'invalid_date', row: rowNum, col: colOf('berlaku'),
        message: `Baris ${rowNum}, kolom "${colOf('berlaku')}": nilai "${cellTextOf(berlakuRaw)}" bukan tanggal valid`,
      });
    }
    const terbit = parseDate(terbitRaw);
    if (terbit.invalid) {
      hasInvalidDate = true;
      rowIssues.push({
        type: 'invalid_date', row: rowNum, col: colOf('terbit'),
        message: `Baris ${rowNum}, kolom "${colOf('terbit')}": nilai "${cellTextOf(terbitRaw)}" bukan tanggal valid`,
      });
    }

    if (hasEmpty) emptyRows += 1;
    if (hasInvalidDate) invalidDateRows += 1;

    if (hasEmpty || hasInvalidDate) {
      issues.push(...rowIssues);
      skipped.push({ row: rowNum, reason: rowIssues[0].message.replace(/^Baris \d+: /, '') });
      return;
    }

    const nomor = cellTextOf(get('nomor')) || null;
    const key = duplicateKey(nama, jenis, nomor);

    // Duplikat di dalam file (kemunculan kedua dan seterusnya dilewati).
    const firstRow = seenInFile.get(key);
    if (firstRow !== undefined) {
      duplicateFileRows += 1;
      const message =
        `Baris ${rowNum}: duplikat dalam file, sama dengan baris ${firstRow} ` +
        `(nama + jenis + nomor)`;
      issues.push({ type: 'duplicate_file', row: rowNum, col: '', message });
      skipped.push({ row: rowNum, reason: `Duplikat dalam file (sama dengan baris ${firstRow})` });
      return;
    }
    seenInFile.set(key, rowNum);

    // Duplikat terhadap database: ditandai, keputusan simpan di confirm
    // (mode tambah dilewati, mode ganti digantikan data baru).
    const duplicateInDb = existingKeys.has(key);
    if (duplicateInDb) {
      duplicateDbRows += 1;
      issues.push({
        type: 'duplicate_db', row: rowNum, col: '',
        message:
          `Baris ${rowNum}: sudah ada di database (nama + jenis + nomor sama). ` +
          'Mode Tambah akan melewatinya, mode Ganti Semua akan menggantikannya.',
      });
    }

    entries.push({
      row: rowNum,
      nama,
      kapal: cellTextOf(get('kapal')) || DEFAULT_SHIP,
      jabatan: cellTextOf(get('jabatan')) || null,
      nik: cellTextOf(get('nik')) || null,
      jenis,
      nomor,
      penerbit: cellTextOf(get('penerbit')) || null,
      terbit: terbit.iso,
      berlaku: berlaku.iso as string,
      ket: cellTextOf(get('ket')) || null,
      key,
      duplicateInDb,
    });
  });

  const summary: UploadSummary = {
    total_rows: dataRows.length,
    valid_rows: entries.length,
    invalid_date_rows: invalidDateRows,
    empty_rows: emptyRows,
    duplicate_file_rows: duplicateFileRows,
    duplicate_db_rows: duplicateDbRows,
  };

  return {
    entries,
    issues: issues.slice(0, MAX_ISSUES_RETURNED),
    issuesTruncated: issues.length > MAX_ISSUES_RETURNED,
    summary,
    skipped,
  };
}
