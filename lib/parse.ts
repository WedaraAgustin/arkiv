// Parser tanggal untuk nilai Excel: objek Date, serial number, string multi-format.
// Tanggal mustahil (31/02, 99/99) dinyatakan invalid, tidak di-rollover JS Date.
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

/** ISO string hanya kalau y/m/d benar-benar tanggal kalender yang ada. */
function validISO(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null; // rollover, mis. 31/02 -> 03/03
  }
  return toISO(d);
}

function expandYear(year: number): number {
  return year < 100 ? year + (year < 50 ? 2000 : 1900) : year;
}

export function parseDate(value: unknown): { iso: string | null; invalid: boolean } {
  if (value === null || value === undefined || value === '') {
    return { iso: null, invalid: false };
  }

  if (value instanceof Date) {
    return isNaN(value.getTime())
      ? { iso: null, invalid: true }
      : { iso: toISO(value), invalid: false };
  }

  // Serial number Excel (hari sejak 1899-12-30)
  if (typeof value === 'number') {
    if (value > 20000 && value < 80000) {
      const d = new Date(Math.round((value - 25569) * 86_400_000));
      if (!isNaN(d.getTime())) return { iso: toISO(d), invalid: false };
    }
    return { iso: null, invalid: true };
  }

  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return { iso: null, invalid: false };

    // yyyy-mm-dd atau yyyy/mm/dd
    let m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
    if (m) {
      const iso = validISO(Number(m[1]), Number(m[2]), Number(m[3]));
      return { iso, invalid: iso === null };
    }

    // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy (hari-dulu, konvensi Indonesia;
    // tidak ada tebakan tukar hari/bulan: bulan > 12 berarti invalid)
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
    if (m) {
      const iso = validISO(expandYear(Number(m[3])), Number(m[2]), Number(m[1]));
      return { iso, invalid: iso === null };
    }

    // dd Mon yyyy (12 Des 2026, 12 Dec 2026, 3 Januari 2027)
    m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{2,4})$/);
    if (m) {
      const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
      if (mon) {
        const iso = validISO(expandYear(Number(m[3])), mon, Number(m[1]));
        return { iso, invalid: iso === null };
      }
    }
    return { iso: null, invalid: true };
  }

  return { iso: null, invalid: true };
}

const ROLE_HINTS: Array<{ role: string; re: RegExp }> = [
  { role: 'kapal', re: /(kapal|ship|vessel)/i },
  { role: 'jabatan', re: /(jabatan|posisi|rank|position)/i },
  { role: 'nik', re: /(\bnik\b|ktp)/i },
  { role: 'berlaku', re: /(berlaku|exp|kadalu|kedalu|berakhir|habis|sampai)/i },
  { role: 'terbit', re: /(terbit|issued|dibuat)/i },
  { role: 'penerbit', re: /(penerbit|issuer|dikeluarkan)/i },
  { role: 'nomor', re: /(nomor|number|no\.?\s|no_|nip)/i },
  { role: 'jenis', re: /(jenis|tipe|type|dokumen|document|sertifikat|certificate)/i },
  { role: 'ket', re: /(\bket\b|keterangan|catatan|note|remark)/i },
  { role: 'nama', re: /(nama|crew|pelaut|pemilik|pegawai|person|karyawan|holder)/i },
];

export function guessRole(colName: string, samples: unknown[]): string | null {
  for (const { role, re } of ROLE_HINTS) {
    if (re.test(colName)) return role;
  }
  // Kolom tanpa hint nama: tanggal kalau >=70% nilai non-kosong terparse.
  const nonEmpty = samples.filter((v) => v !== null && v !== undefined && v !== '');
  if (nonEmpty.length >= 2) {
    const okDates = nonEmpty.filter((v) => parseDate(v).iso !== null);
    if (okDates.length / nonEmpty.length >= 0.7) return 'berlaku';
  }
  return null;
}
