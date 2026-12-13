// Matematika kalender murni untuk view Kalender.
// Semua hitungan memakai Date.UTC supaya tidak kena geser zona waktu/DST.
// Minggu mulai Senin, nama bulan/hari bahasa Indonesia.

export const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;

export const DAY_NAMES_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Jumlah hari dalam bulan (monthIndex 0-11). */
export function daysInMonth(year: number, monthIndex: number): number {
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[((monthIndex % 12) + 12) % 12];
}

/** Geser bulan; monthIndex hasil selalu 0-11, tahun menyesuaikan. */
export function addMonths(
  year: number, monthIndex: number, delta: number,
): { year: number; monthIndex: number } {
  const total = year * 12 + monthIndex + delta;
  return { year: Math.floor(total / 12), monthIndex: ((total % 12) + 12) % 12 };
}

export function toISODate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/** ISO hari ini menurut tanggal lokal pemakai. */
export function todayISO(today: Date = new Date()): string {
  return toISODate(today.getFullYear(), today.getMonth(), today.getDate());
}

export type CalendarCell = {
  iso: string;
  day: number;
  inMonth: boolean;
  /** 0 = Senin ... 6 = Minggu */
  weekday: number;
};

/**
 * Sel kalender satu bulan, minggu mulai Senin.
 * Sel sebelum tanggal 1 dan sesudah akhir bulan diisi tanggal
 * bulan tetangga (inMonth=false) supaya grid selalu utuh per minggu.
 */
export function monthMatrix(year: number, monthIndex: number): CalendarCell[] {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  // getUTCDay: 0=Minggu..6=Sabtu -> geser jadi 0=Senin..6=Minggu
  const lead = (first.getUTCDay() + 6) % 7;
  const total = daysInMonth(year, monthIndex);
  const cellCount = Math.ceil((lead + total) / 7) * 7;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < cellCount; i++) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - lead + i));
    cells.push({
      iso: toISODate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
      weekday: i % 7,
    });
  }
  return cells;
}

export function monthLabel(year: number, monthIndex: number): string {
  return `${MONTH_NAMES_ID[((monthIndex % 12) + 12) % 12]} ${year}`;
}

/** "13 Desember 2026" dari ISO yyyy-mm-dd; kembalikan input bila tidak valid. */
export function longDateID(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${MONTH_NAMES_ID[m - 1]} ${y}`;
}
