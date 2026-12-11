import { AlertStatus, DocumentWithStatus, DocType, Document } from './types';

export function computeStatus(expiryDate: string, warnMonths: number): { days_left: number; status: AlertStatus } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(expiryDate);
  const ms = expiry.getTime() - today.getTime();
  const days_left = Math.floor(ms / (1000 * 60 * 60 * 24));

  let status: AlertStatus;
  if (days_left < 0) status = 'EXPIRED';
  else if (days_left <= 30) status = 'CRITICAL';
  else if (days_left <= 90) status = 'WARN';
  else if (days_left <= warnMonths * 30) status = 'SOON';
  else status = 'OK';

  return { days_left, status };
}

export function enrichDocuments(docs: Document[], docTypes: DocType[]): DocumentWithStatus[] {
  const typeMap = new Map(docTypes.map(t => [t.name.toLowerCase(), t.warn_months]));
  return docs.map(doc => {
    const warn_months = typeMap.get(doc.doc_type.toLowerCase()) ?? 3;
    const { days_left, status } = computeStatus(doc.expiry_date, warn_months);
    return { ...doc, days_left, status, warn_months };
  });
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
  const dt = new Date(d);
  return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function daysLeftLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)} hari lalu`;
  if (days === 0) return 'Hari ini';
  return `${days} hari lagi`;
}
