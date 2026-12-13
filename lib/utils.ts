import type { AlertStatus, DocumentRow, DocumentWithStatus } from './types';

/**
 * Status kedaluwarsa, satu aturan untuk dashboard/filter/label:
 * EXPIRED < 0 hari, CRITICAL <= 30, WARN <= 90, SOON <= 180, OK selebihnya.
 * `today` bisa diinjeksi untuk test.
 */
export function computeStatus(
  berlaku: string,
  today: Date = new Date(),
): { days_left: number; status: AlertStatus } {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = berlaku.split('-').map(Number);
  const expiry = new Date(y, (m ?? 1) - 1, d ?? 1);
  const days_left = Math.round((expiry.getTime() - start.getTime()) / 86_400_000);

  let status: AlertStatus;
  if (days_left < 0) status = 'EXPIRED';
  else if (days_left <= 30) status = 'CRITICAL';
  else if (days_left <= 90) status = 'WARN';
  else if (days_left <= 180) status = 'SOON';
  else status = 'OK';

  return { days_left, status };
}

export function enrichDocuments(docs: DocumentRow[]): DocumentWithStatus[] {
  return docs.map((doc) => ({ ...doc, ...computeStatus(doc.berlaku) }));
}

export function statusLabel(status: AlertStatus): string {
  switch (status) {
    case 'EXPIRED': return 'KEDALUWARSA';
    case 'CRITICAL': return 'KRITIS';
    case 'WARN': return 'PERINGATAN';
    case 'SOON': return 'SEGERA';
    case 'OK': return 'AMAN';
  }
}

export function formatDate(d: string | null): string {
  if (!d) return '-';
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) return d;
  return new Date(y, m - 1, day).toLocaleDateString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function daysLeftLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)} hari lalu`;
  if (days === 0) return 'Hari ini';
  return `${days} hari lagi`;
}
