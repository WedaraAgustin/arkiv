// Parser tanggal seragam untuk nilai Excel: objek Date, serial number, string multi-format.
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, jun: 6, jul: 7,
  agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(value: unknown): { iso: string | null; invalid: boolean } {
  if (value === null || value === undefined || value === '') return { iso: null, invalid: false };

  // Objek Date langsung (cellDates: true)
  if (value instanceof Date && !isNaN(value.getTime())) return { iso: toISO(value), invalid: false };

  // Serial number Excel (hari sejak 1899-12-30)
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const d = new Date(Math.round((value - 25569) * 86400 * 1000));
    if (!isNaN(d.getTime())) return { iso: toISO(d), invalid: false };
  }

  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return { iso: null, invalid: false };

    // yyyy-mm-dd atau yyyy/mm/dd
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m) {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return isNaN(d.getTime()) ? { iso: null, invalid: true } : { iso: toISO(d), invalid: false };
    }

    // dd/mm/yyyy atau dd-mm-yyyy (asumsi hari-dulu, konvensi Indonesia)
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (m) {
      let day = Number(m[1]);
      let mon = Number(m[2]);
      let year = Number(m[3]);
      if (year < 100) year += year < 50 ? 2000 : 1900;
      if (mon > 12 && day <= 12) { const t = day; day = mon; mon = t; }
      const d = new Date(year, mon - 1, day);
      return isNaN(d.getTime()) ? { iso: null, invalid: true } : { iso: toISO(d), invalid: false };
    }

    // dd Mon yyyy (contoh: 12 Des 2026, 12 Dec 2026)
    m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{2,4})$/);
    if (m) {
      const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
      let year = Number(m[3]);
      if (year < 100) year += year < 50 ? 2000 : 1900;
      if (mon) {
        const d = new Date(year, mon - 1, Number(m[1]));
        if (!isNaN(d.getTime())) return { iso: toISO(d), invalid: false };
      }
    }
    return { iso: null, invalid: true };
  }

  return { iso: null, invalid: true };
}

const ROLE_HINTS: Array<{ role: string; re: RegExp }> = [
  { role: 'tanggal_exp', re: /(exp|kadalu|kedalu|berakhir|habis.*berlaku|valid.*sampai|sampai.*tgl|tgl.*sampai)/i },
  { role: 'tanggal_terbit', re: /(terbit|issued|dibuat|tgl.*buat)/i },
  { role: 'nama', re: /(nama|pemilik|pegawai|person|karyawan|holder)/i },
  { role: 'jenis', re: /(jenis|tipe|type|dokumen|document)/i },
  { role: 'nomor', re: /(nomor|no\.?\s|number|nip|no_)/i },
  { role: 'catatan', re: /(catatan|note|keterangan|remark)/i },
];

export function guessRole(colName: string, samples: unknown[]): string | null {
  for (const { role, re } of ROLE_HINTS) {
    if (re.test(colName)) return role;
  }
  // Kolom tanpa hint nama: tanggal kalau >=70% nilai non-kosong terparse sebagai tanggal
  const nonEmpty = samples.filter(v => v !== null && v !== undefined && v !== '');
  if (nonEmpty.length >= 2) {
    const parsed = nonEmpty.filter(v => parseDate(v).iso !== null || parseDate(v).invalid === false && v instanceof Date);
    const okDates = nonEmpty.filter(v => parseDate(v).iso !== null);
    if (okDates.length / nonEmpty.length >= 0.7) {
      return 'tanggal_exp';
    }
  }
  return null;
}
