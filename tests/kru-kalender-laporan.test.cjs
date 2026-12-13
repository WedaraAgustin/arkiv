// Test kalender (matematika tanggal), grup kru, dan laporan.
// Jalankan: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isLeapYear, daysInMonth, addMonths, monthMatrix, monthLabel, longDateID,
} = require('../.test-dist/calendar.js');
const { groupCrew } = require('../.test-dist/crew.js');
const {
  filterReportDocs, countByStatus, dateTextID, reportRows,
} = require('../.test-dist/report.js');

test('kabisat: 2024 & 2000 kabisat, 2026 & 1900 tidak', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(2026), false);
  assert.equal(isLeapYear(1900), false);
  assert.equal(daysInMonth(2024, 1), 29);
  assert.equal(daysInMonth(2026, 1), 28);
  assert.equal(daysInMonth(2026, 0), 31);
  assert.equal(daysInMonth(2026, 3), 30);
});

test('addMonths melewati batas tahun dua arah', () => {
  assert.deepEqual(addMonths(2026, 11, 1), { year: 2027, monthIndex: 0 });
  assert.deepEqual(addMonths(2026, 0, -1), { year: 2025, monthIndex: 11 });
  assert.deepEqual(addMonths(2026, 5, 12), { year: 2027, monthIndex: 5 });
  assert.deepEqual(addMonths(2026, 5, -12), { year: 2025, monthIndex: 5 });
});

test('monthMatrix: Des 2026 mulai Selasa, minggu mulai Senin', () => {
  // 1 Des 2026 = Selasa, jadi 1 sel pengisi (30 Nov) di depan.
  const cells = monthMatrix(2026, 11);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].iso, '2026-11-30');
  assert.equal(cells[0].inMonth, false);
  assert.equal(cells[0].weekday, 0);
  assert.equal(cells[1].iso, '2026-12-01');
  assert.equal(cells[1].weekday, 1);
  const inMonth = cells.filter((c) => c.inMonth);
  assert.equal(inMonth.length, 31);
  assert.equal(inMonth[30].iso, '2026-12-31');
  // 31 Des 2026 = Kamis, grid ditutup 3 Jan 2027 (Minggu).
  assert.equal(cells[cells.length - 1].iso, '2027-01-03');
  assert.equal(cells[cells.length - 1].weekday, 6);
});

test('monthMatrix: Feb kabisat 2024 punya 29, Feb 2026 punya 28', () => {
  assert.equal(monthMatrix(2024, 1).filter((c) => c.inMonth).length, 29);
  assert.equal(monthMatrix(2026, 1).filter((c) => c.inMonth).length, 28);
  const feb24 = monthMatrix(2024, 1);
  assert.ok(feb24.some((c) => c.iso === '2024-02-29' && c.inMonth));
});

test('monthMatrix: bulan mulai Senin tidak ada sel pengisi depan', () => {
  // 1 Jun 2026 = Senin.
  const cells = monthMatrix(2026, 5);
  assert.equal(cells[0].iso, '2026-06-01');
  assert.equal(cells[0].inMonth, true);
  assert.equal(cells[0].weekday, 0);
});

test('label Indonesia', () => {
  assert.equal(monthLabel(2026, 11), 'Desember 2026');
  assert.equal(longDateID('2026-12-13'), '13 Desember 2026');
  assert.equal(dateTextID('2027-05-12'), '12/05/2027');
  assert.equal(dateTextID(null), '-');
});

// ─── grup kru + laporan ──────────────────────────────────────────────────────
function doc(id, crewId, name, jenis, days, status, shipId = 's1', shipName = 'KM A') {
  return {
    id, crew_id: crewId, jenis, nomor: `N-${id}`, penerbit: 'Ditkapel',
    terbit: null, berlaku: '2027-01-01', ket: null, sumber: 'excel',
    created_at: '', days_left: days, status,
    crew: {
      id: crewId, ship_id: shipId, name, jabatan: 'ABK', nik: '123',
      created_at: '',
      ships: { id: shipId, name: shipName, flag: null, type: null, created_at: '' },
    },
  };
}

const DOCS = [
  doc('1', 'c1', 'Budi', 'Paspor', 150, 'SOON'),
  doc('2', 'c1', 'Budi', 'BST', 150, 'SOON'),
  doc('3', 'c1', 'Budi', 'Medical', -5, 'EXPIRED'),
  doc('4', 'c2', 'Andi', 'BST', 60, 'WARN'),
  doc('5', 'c2', 'Andi', 'GMDSS', 400, 'OK', 's2', 'MT B'),
];

test('groupCrew: grup, urut mendesak, status terburuk, kesehatan', () => {
  const groups = groupCrew(DOCS);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].name, 'Budi'); // Medical lewat 5 hari paling mendesak
  assert.equal(groups[0].docs.length, 3);
  assert.equal(groups[0].docs[0].jenis, 'Medical');
  assert.equal(groups[0].worstStatus, 'EXPIRED');
  // Alert Budi: Paspor 150 (jendela 180) + Medical lewat; BST 150 tidak.
  assert.equal(groups[0].alertCount, 2);
  assert.equal(groups[0].healthPct, 33);
  assert.equal(groups[1].name, 'Andi');
  assert.equal(groups[1].alertCount, 1);
  assert.equal(groups[1].healthPct, 50);
});

test('filterReportDocs: cakupan + filter kapal', () => {
  assert.equal(filterReportDocs(DOCS, 'semua').length, 5);
  // Akan kadaluwarsa = alert: Paspor 150, Medical lewat, BST 60.
  assert.deepEqual(
    filterReportDocs(DOCS, 'akan-kadaluwarsa').map((d) => d.id),
    ['3', '4', '1'],
  );
  assert.deepEqual(filterReportDocs(DOCS, 'sudah-lewat').map((d) => d.id), ['3']);
  assert.equal(filterReportDocs(DOCS, 'semua', 's2').length, 1);
  assert.equal(filterReportDocs(DOCS, 'akan-kadaluwarsa', 's2').length, 0);
});

test('countByStatus + reportRows', () => {
  const counts = countByStatus(DOCS);
  assert.deepEqual(counts, { EXPIRED: 1, CRITICAL: 0, WARN: 1, SOON: 2, OK: 1 });
  const rows = reportRows([DOCS[0]]);
  assert.equal(rows[0].nama, 'Budi');
  assert.equal(rows[0].berlaku, '01/01/2027');
  assert.equal(rows[0].sisaHari, 150);
  assert.equal(rows[0].status, 'SOON');
});
