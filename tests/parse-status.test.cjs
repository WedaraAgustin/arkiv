// Test logika murni parseDate + computeStatus.
// Jalankan: npm test  (meng-compile lib/parse.ts & lib/utils.ts ke .test-dist/)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseDate, guessRole } = require('../.test-dist/parse.js');
const { computeStatus } = require('../.test-dist/utils.js');

test('parseDate: format Indonesia yang valid', () => {
  assert.equal(parseDate('12/12/2026').iso, '2026-12-12');
  assert.equal(parseDate('03-01-2027').iso, '2027-01-03');
  assert.equal(parseDate('2026-12-12').iso, '2026-12-12');
  assert.equal(parseDate('12 Des 2026').iso, '2026-12-12');
  assert.equal(parseDate('3 Januari 2027').iso, '2027-01-03');
  assert.equal(parseDate('29/02/2028').iso, '2028-02-29'); // tahun kabisat
});

test('parseDate: tanggal mustahil invalid, bukan rollover', () => {
  assert.equal(parseDate('31/02/2026').invalid, true);
  assert.equal(parseDate('29/02/2026').invalid, true); // bukan kabisat
  assert.equal(parseDate('99/99/2026').invalid, true);
  assert.equal(parseDate('12/13/2026').invalid, true); // bulan 13, tidak ditukar
  assert.equal(parseDate('2026-02-31').invalid, true);
  assert.equal(parseDate('31 Des 2026').iso, '2026-12-31');
  assert.equal(parseDate('32 Des 2026').invalid, true);
});

test('parseDate: kosong bukan invalid, sampah invalid', () => {
  assert.deepEqual(parseDate(''), { iso: null, invalid: false });
  assert.deepEqual(parseDate(null), { iso: null, invalid: false });
  assert.equal(parseDate('bukan tanggal').invalid, true);
  assert.equal(parseDate(new Date(2026, 11, 12)).iso, '2026-12-12');
});

test('guessRole: kolom kapal/crew/dokumen', () => {
  assert.equal(guessRole('Nama Kapal', []), 'kapal');
  assert.equal(guessRole('Nama Crew', []), 'nama');
  assert.equal(guessRole('Jabatan', []), 'jabatan');
  assert.equal(guessRole('NIK', []), 'nik');
  assert.equal(guessRole('Jenis Dokumen', []), 'jenis');
  assert.equal(guessRole('No. Sertifikat', []), 'nomor');
  assert.equal(guessRole('Penerbit', []), 'penerbit');
  assert.equal(guessRole('Tgl Terbit', []), 'terbit');
  assert.equal(guessRole('Berlaku Sampai', []), 'berlaku');
  assert.equal(guessRole('Keterangan', []), 'ket');
});

test('computeStatus: batas 0/30/90/180 hari', () => {
  const today = new Date(2026, 11, 13); // 13 Des 2026
  assert.equal(computeStatus('2026-12-12', today).status, 'EXPIRED');
  assert.equal(computeStatus('2026-12-13', today).status, 'CRITICAL');
  assert.equal(computeStatus('2027-01-12', today).status, 'CRITICAL'); // 30 hari
  assert.equal(computeStatus('2027-01-13', today).status, 'WARN'); // 31 hari
  assert.equal(computeStatus('2027-03-13', today).status, 'WARN'); // 90 hari
  assert.equal(computeStatus('2027-03-14', today).status, 'SOON'); // 91 hari
  assert.equal(computeStatus('2027-06-11', today).status, 'SOON'); // 180 hari
  assert.equal(computeStatus('2027-06-12', today).status, 'OK'); // 181 hari
  assert.equal(computeStatus('2026-12-13', today).days_left, 0);
});
