// Penyaringan + baris laporan rekap kedaluwarsa. Helper murni.
import { isAlert } from './alerts';
import type { AlertStatus, DocumentWithStatus } from './types';

export type ReportScope = 'semua' | 'akan-kadaluwarsa' | 'sudah-lewat';

export const REPORT_SCOPE_LABEL: Record<ReportScope, string> = {
  semua: 'Semua dokumen',
  'akan-kadaluwarsa': 'Akan kadaluwarsa',
  'sudah-lewat': 'Sudah lewat',
};

/**
 * Saring dokumen untuk laporan.
 * - akan-kadaluwarsa: masuk jendela peringatan (paspor 180 hari,
 *   dokumen lain 90 hari) termasuk yang sudah lewat, sama seperti alert.
 * - sudah-lewat: days_left < 0 saja.
 * Hasil urut sisa hari terkecil.
 */
export function filterReportDocs(
  docs: DocumentWithStatus[],
  scope: ReportScope,
  shipId = '',
): DocumentWithStatus[] {
  return docs
    .filter((d) => !shipId || d.crew?.ship_id === shipId)
    .filter((d) => {
      if (scope === 'sudah-lewat') return d.days_left < 0;
      if (scope === 'akan-kadaluwarsa') return isAlert(d);
      return true;
    })
    .sort((a, b) => a.days_left - b.days_left);
}

export function countByStatus(
  docs: DocumentWithStatus[],
): Record<AlertStatus, number> {
  const out: Record<AlertStatus, number> = {
    EXPIRED: 0, CRITICAL: 0, WARN: 0, SOON: 0, OK: 0,
  };
  for (const d of docs) out[d.status] += 1;
  return out;
}

/** yyyy-mm-dd -> dd/mm/yyyy untuk kolom laporan/Excel. */
export function dateTextID(iso: string | null): string {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

export type ReportRow = {
  nama: string;
  jabatan: string;
  kapal: string;
  jenis: string;
  nomor: string;
  penerbit: string;
  berlaku: string;
  sisaHari: number;
  status: AlertStatus;
};

export function reportRows(docs: DocumentWithStatus[]): ReportRow[] {
  return docs.map((d) => ({
    nama: d.crew?.name ?? 'Tanpa nama',
    jabatan: d.crew?.jabatan ?? '-',
    kapal: d.crew?.ships?.name ?? '-',
    jenis: d.jenis,
    nomor: d.nomor ?? '-',
    penerbit: d.penerbit ?? '-',
    berlaku: dateTextID(d.berlaku),
    sisaHari: d.days_left,
    status: d.status,
  }));
}

export const REPORT_HEADERS = [
  'Nama', 'Jabatan', 'Kapal', 'Jenis', 'Nomor', 'Penerbit',
  'Berlaku', 'Sisa Hari', 'Status',
] as const;
