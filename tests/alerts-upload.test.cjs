// Test helper alert (paspor 180 hari vs umum 90 hari) + pemeriksaan
// upload (tanggal invalid, kosong, duplikat file & database).
// Jalankan: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isPassport, warningWindowDays, isAlert, isExpiringSoon,
  buildAlerts, summarizeAlerts, alertReason,
} = require('../.test-dist/alerts.js');
const { analyzeRows, duplicateKey } = require('../.test-dist/upload-check.js');

test('isPassport: Paspor/Passport case-insensitive', () => {
  assert.equal(isPassport('Paspor'), true);
  assert.equal(isPassport('passport'), true);
  assert.equal(isPassport('PASPOR RI'), true);
  assert.equal(isPassport('Passport Crew'), true);
  assert.equal(isPassport('BST'), false);
  assert.equal(isPassport('Buku Pelaut'), false);
  assert.equal(isPassport(''), false);
  assert.equal(isPassport(null), false);
});

test('jendela peringatan: paspor 180, umum 90', () => {
  assert.equal(warningWindowDays('Paspor'), 180);
  assert.equal(warningWindowDays('Passport'), 180);
  assert.equal(warningWindowDays('BST'), 90);
  assert.equal(warningWindowDays('Medical'), 90);
});

test('alert: paspor 150 hari masuk, dokumen lain 150 hari tidak', () => {
  assert.equal(isAlert({ jenis: 'Paspor', days_left: 150 }), true);
  assert.equal(isAlert({ jenis: 'BST', days_left: 150 }), false);
  assert.equal(isExpiringSoon({ jenis: 'Paspor', days_left: 150 }), true);
  assert.equal(isExpiringSoon({ jenis: 'BST', days_left: 150 }), false);
});

test('alert: batas tepat 90/180 dan expired', () => {
  assert.equal(isAlert({ jenis: 'BST', days_left: 90 }), true);
  assert.equal(isAlert({ jenis: 'BST', days_left: 91 }), false);
  assert.equal(isAlert({ jenis: 'Paspor', days_left: 180 }), true);
  assert.equal(isAlert({ jenis: 'Paspor', days_left: 181 }), false);
  assert.equal(isAlert({ jenis: 'BST', days_left: 0 }), true);
  assert.equal(isAlert({ jenis: 'BST', days_left: -1 }), true);
  assert.equal(isAlert({ jenis: 'Paspor', days_left: -400 }), true);
  assert.equal(isExpiringSoon({ jenis: 'BST', days_left: -1 }), false);
});

test('buildAlerts: expired dulu, lalu sisa hari terkecil', () => {
  const docs = [
    { jenis: 'BST', days_left: 80 },
    { jenis: 'Paspor', days_left: 170 },
    { jenis: 'BST', days_left: -2 },
    { jenis: 'Medical', days_left: 200 },
    { jenis: 'COC', days_left: -30 },
    { jenis: 'GMDSS', days_left: 10 },
  ];
  const alerts = buildAlerts(docs);
  assert.deepEqual(alerts.map((d) => d.days_left), [-30, -2, 10, 80, 170]);
  const s = summarizeAlerts(docs);
  assert.equal(s.total, 5);
  assert.equal(s.expired, 2);
  assert.equal(s.critical, 1);
  assert.equal(s.passportSoon, 1);
});

test('alertReason: paspor menyebut jendela 6 bulan', () => {
  assert.match(alertReason({ jenis: 'Paspor', days_left: 150 }), /6 bulan/);
  assert.match(alertReason({ jenis: 'BST', days_left: 40 }), /3 bulan/);
  assert.match(alertReason({ jenis: 'BST', days_left: -5 }), /kedaluwarsa 5 hari/);
});

// ─── pemeriksaan upload ──────────────────────────────────────────────────────
const HEADERS = ['Nama Crew', 'Kapal', 'Jenis', 'Nomor', 'Berlaku', 'Terbit'];
const MAPPING = {
  nama: 'Nama Crew', kapal: 'Kapal', jenis: 'Jenis',
  nomor: 'Nomor', berlaku: 'Berlaku', terbit: 'Terbit',
};

test('analyzeRows: baris valid lolos, ringkasan benar', () => {
  const r = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING,
    dataRows: [
      ['Bambang', 'KM A', 'Paspor', 'X123', '12/12/2027', '12/12/2022'],
      ['Rudi', 'KM A', 'BST', 'B-1', '2027-06-01', ''],
    ],
  });
  assert.equal(r.entries.length, 2);
  assert.equal(r.summary.total_rows, 2);
  assert.equal(r.summary.valid_rows, 2);
  assert.equal(r.summary.invalid_date_rows, 0);
  assert.equal(r.entries[0].berlaku, '2027-12-12');
});

test('analyzeRows: tanggal invalid ditandai per baris + dilewati', () => {
  const r = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING,
    dataRows: [
      ['Bambang', 'KM A', 'Paspor', 'X123', '31/02/2027', ''],
      ['Rudi', 'KM A', 'BST', 'B-1', 'bukan tanggal', ''],
      ['Andi', 'KM A', 'BST', 'B-2', '01/06/2027', '99/99/2020'],
    ],
  });
  assert.equal(r.entries.length, 0);
  assert.equal(r.summary.invalid_date_rows, 3);
  assert.equal(r.skipped.length, 3);
  assert.ok(r.issues.every((i) => i.type === 'invalid_date'));
  assert.equal(r.issues[0].row, 2);
});

test('analyzeRows: kosong nama/jenis/berlaku ditandai + dilewati', () => {
  const r = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING,
    dataRows: [
      ['', 'KM A', 'Paspor', 'X123', '12/12/2027', ''],
      ['Rudi', 'KM A', '', 'B-1', '12/12/2027', ''],
      ['Andi', 'KM A', 'BST', 'B-2', '', ''],
      ['Sari', 'KM A', 'BST', 'B-3', '12/12/2027', ''],
    ],
  });
  assert.equal(r.entries.length, 1);
  assert.equal(r.summary.empty_rows, 3);
  assert.equal(r.issues.filter((i) => i.type === 'empty_required').length, 3);
});

test('analyzeRows: duplikat dalam file case-insensitive nama+jenis+nomor', () => {
  const r = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING,
    dataRows: [
      ['Bambang Sutrisno', 'KM A', 'Paspor', 'X123', '12/12/2027', ''],
      ['bambang sutrisno', 'KM B', 'PASPOR', 'x123', '01/01/2028', ''],
      ['Bambang Sutrisno', 'KM A', 'BST', 'X123', '12/12/2027', ''],
    ],
  });
  assert.equal(r.entries.length, 2);
  assert.equal(r.summary.duplicate_file_rows, 1);
  assert.equal(r.issues[0].type, 'duplicate_file');
  assert.equal(r.issues[0].row, 3);
});

test('analyzeRows: duplikat terhadap database ditandai, tetap entry', () => {
  const existing = new Set([duplicateKey('Bambang', 'Paspor', 'X123')]);
  const r = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING, existingKeys: existing,
    dataRows: [
      ['BAMBANG', 'KM A', 'passport', 'x123', '12/12/2027', ''],
      ['Rudi', 'KM A', 'BST', 'B-1', '12/12/2027', ''],
    ],
  });
  // "passport" dan "Paspor" jenis yang sama: tetap duplikat.
  assert.equal(r.summary.duplicate_db_rows, 1);
  const r2 = analyzeRows({
    headers: HEADERS, roleToCol: MAPPING, existingKeys: existing,
    dataRows: [['BAMBANG', 'KM A', 'Paspor', 'x123', '12/12/2027', '']],
  });
  assert.equal(r2.summary.duplicate_db_rows, 1);
  assert.equal(r2.entries.length, 1);
  assert.equal(r2.entries[0].duplicateInDb, true);
  assert.equal(r2.issues[0].type, 'duplicate_db');
});
