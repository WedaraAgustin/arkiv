// Logika peringatan kedaluwarsa per jenis dokumen (target user):
// paspor diperingatkan 6 bulan (180 hari) sebelum habis, dokumen lain
// 3 bulan (90 hari) sebelum habis. Sudah lewat selalu alert.
// Helper murni supaya bisa di-unit-test tanpa database/UI.

export const PASSPORT_WINDOW_DAYS = 180;
export const DEFAULT_WINDOW_DAYS = 90;

/** Jenis paspor: "Paspor", "Passport", "Paspor RI", dll (case-insensitive). */
export function isPassport(jenis: string | null | undefined): boolean {
  if (!jenis) return false;
  return /paspor|passport/i.test(jenis.trim());
}

/** Jendela peringatan (hari) untuk satu jenis dokumen. */
export function warningWindowDays(jenis: string | null | undefined): number {
  return isPassport(jenis) ? PASSPORT_WINDOW_DAYS : DEFAULT_WINDOW_DAYS;
}

export type AlertLike = {
  jenis: string;
  days_left: number;
};

/**
 * Masuk daftar peringatan/alert?
 * - Sudah kedaluwarsa (days_left < 0): selalu ya.
 * - Paspor sisa <= 180 hari: ya. Dokumen lain sisa <= 90 hari: ya.
 * - Paspor sisa 150 hari masuk, dokumen lain sisa 150 hari tidak.
 */
export function isAlert(doc: AlertLike): boolean {
  if (doc.days_left < 0) return true;
  return doc.days_left <= warningWindowDays(doc.jenis);
}

/** Akan kadaluwarsa (belum lewat, tapi sudah masuk jendela peringatan). */
export function isExpiringSoon(doc: AlertLike): boolean {
  return doc.days_left >= 0 && doc.days_left <= warningWindowDays(doc.jenis);
}

export type AlertLevel = 'expired' | 'critical' | 'warning';

export function alertLevel(doc: AlertLike): AlertLevel | null {
  if (!isAlert(doc)) return null;
  if (doc.days_left < 0) return 'expired';
  if (doc.days_left <= 30) return 'critical';
  return 'warning';
}

/** Alasan alert dalam bahasa operator, menyebut jendela paspor bila relevan. */
export function alertReason(doc: AlertLike): string {
  if (doc.days_left < 0) {
    return `Sudah kedaluwarsa ${Math.abs(doc.days_left)} hari lalu`;
  }
  if (doc.days_left === 0) return 'Kedaluwarsa hari ini';
  if (isPassport(doc.jenis)) {
    return `Paspor: ${doc.days_left} hari lagi (peringatan 6 bulan sebelum habis)`;
  }
  return `${doc.days_left} hari lagi (peringatan 3 bulan sebelum habis)`;
}

/**
 * Urut alert paling mendesak dulu: yang sudah lewat paling lama di atas,
 * lalu sisa hari terkecil. Urutan days_left menaik memenuhi keduanya.
 */
export function sortAlerts<T extends AlertLike>(docs: T[]): T[] {
  return [...docs].sort((a, b) => a.days_left - b.days_left);
}

/** Semua dokumen yang jadi alert, sudah terurut paling mendesak. */
export function buildAlerts<T extends AlertLike>(docs: T[]): T[] {
  return sortAlerts(docs.filter(isAlert));
}

export type AlertSummary = {
  total: number;
  expired: number;
  critical: number;
  warning: number;
  passportSoon: number;
};

export function summarizeAlerts<T extends AlertLike>(docs: T[]): AlertSummary {
  const alerts = docs.filter(isAlert);
  return {
    total: alerts.length,
    expired: alerts.filter((d) => d.days_left < 0).length,
    critical: alerts.filter((d) => d.days_left >= 0 && d.days_left <= 30).length,
    warning: alerts.filter((d) => d.days_left > 30).length,
    passportSoon: alerts.filter(
      (d) => isPassport(d.jenis) && d.days_left > DEFAULT_WINDOW_DAYS,
    ).length,
  };
}
