# ARKIV — Manajemen Dokumen Crew Kapal

Monitoring kedaluwarsa dokumen crew kapal (sertifikat, buku pelaut, dll).
Next.js 14 + Supabase (Postgres + Auth), deploy di Vercel.

## Fitur

- Login email + password (Supabase Auth). Tanpa login tidak ada data yang tampil,
  dan semua API route memverifikasi token session di server.
- Dashboard "Fleet Bento" (mobile-first, bottom nav di HP): hero dokumen
  paling mendesak, strip kepadatan masa berlaku 6 bulan, ring kesehatan
  per kapal, dan alert center.
- Alert kedaluwarsa per jenis: paspor diperingatkan **6 bulan (180 hari)**
  sebelum habis, dokumen lain **3 bulan (90 hari)** sebelum habis; yang
  sudah lewat selalu alert. Badge jumlah alert di nav + tombol notifikasi
  browser opsional (izin hanya diminta saat tombol diklik).
  Status chip: LEWAT (< 0 hari), KRITIS (≤ 30), PERHATIAN (≤ 90),
  SEGERA (≤ 180), AMAN (selebihnya).
- Daftar dokumen sebagai kartu sertifikat (nomor seri, penerbit, stempel
  status miring) dengan cari (nama crew / nomor / jenis / kapal), filter
  "Akan kadaluwarsa" (jendela per jenis di atas), status, jenis, kapal,
  dan pagination.
- CRUD kapal. Menghapus kapal ikut menghapus crew + dokumennya (FK cascade).
- Impor Excel (.xlsx, maks 5 MB, maks 5.000 baris) dengan pemetaan kolom:
  Nama Crew, Kapal, Jabatan, NIK, Jenis, Nomor, Penerbit, Terbit, Berlaku,
  Keterangan. Sebelum disimpan, sistem memeriksa setiap baris dan
  menampilkan preview: format tanggal, data kosong di kolom penting
  (nama/jenis/berlaku), duplikat di dalam file dan duplikat terhadap
  database (nama + jenis + nomor, case-insensitive), lengkap dengan
  ringkasan hitungan dan tanda per baris. Mengubah pemetaan kolom
  mengulang pemeriksaan. Baris bermasalah dilewati + dilaporkan;
  duplikat database dilewati pada mode Tambah. Kapal/crew yang sudah ada
  dipakai ulang (nama case-insensitive). Mode "Ganti Semua" menyimpan
  data baru dulu, baru menghapus data lama — kalau impor gagal atau tidak
  ada baris valid, data lama tidak berubah.

## Schema database

Lihat `supabase/migrations/0001_schema.sql`:

- `ships(id, name, flag, type, created_at)`
- `crew(id, ship_id → ships cascade, name, jabatan, nik, created_at)`
- `documents(id, crew_id → crew cascade, jenis, nomor, penerbit, terbit,
  berlaku, ket, sumber, created_at)`

RLS aktif di semua tabel; hanya role `authenticated` yang boleh akses.

## Setup lokal

```bash
npm install
cp .env.example .env.local   # isi nilainya, lihat di bawah
npm run dev
```

### Environment variables

| Nama | Keterangan |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase, mis. `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon/publishable key (dipakai browser untuk login) |
| `SUPABASE_SERVICE_KEY` | Service role key, **server-only**, jangan pernah diekspos ke browser |

Di Vercel, isi ketiganya untuk Production **dan** Preview/Development supaya
preview deployment tidak error.

### Membuat user login

Tidak ada halaman daftar. Buat user di Supabase Dashboard →
Authentication → Users → Add user (email + password), lalu login dengan
akun itu. Nonaktifkan sign-up publik di Authentication → Providers → Email
kalau tidak ingin ada yang mendaftar sendiri.

### Database baru dari nol

Jalankan `supabase/migrations/0001_schema.sql` di Supabase SQL Editor,
lalu buat user seperti di atas.

## Test

```bash
npm test        # parseDate, status, alert paspor/umum, pemeriksaan upload (node:test)
npx tsc --noEmit
npm run build
```
