'use client';
import { useState, useEffect } from 'react';
import { DocumentWithStatus, Document, DocType } from '@/lib/types';
import { enrichDocuments, statusLabel, formatDate, daysLeftLabel } from '@/lib/utils';

type View = 'dashboard' | 'upload' | 'dokumen' | 'pengaturan';

export default function Home() {
  const [view, setView] = useState<View>('dashboard');
  const [docs, setDocs] = useState<DocumentWithStatus[]>([]);
  const [docTypes, setDocTypes] = useState<DocType[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<DocumentWithStatus | null>(null);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    const [docsRes, typesRes] = await Promise.all([
      fetch('/api/documents').then(r => r.json()),
      fetch('/api/doc-types').then(r => r.json()),
    ]);
    const types: DocType[] = Array.isArray(typesRes) ? typesRes : [];
    const enriched = enrichDocuments(Array.isArray(docsRes) ? docsRes as Document[] : [], types);
    setDocs(enriched);
    setDocTypes(types);
    setLoading(false);
  }

  const alerts = docs.filter(d => d.status !== 'OK');
  const expired = docs.filter(d => d.status === 'EXPIRED');
  const critical = docs.filter(d => d.status === 'CRITICAL');
  const warn = docs.filter(d => d.status === 'WARN');
  const soon = docs.filter(d => d.status === 'SOON');

  return (
    <>
      <nav className="nav">
        <div className="nav-inner">
          <div className="nav-brand">ARK<span>IV</span></div>
          <div className="nav-links">
            {(['dashboard', 'upload', 'dokumen', 'pengaturan'] as View[]).map(v => (
              <button key={v} className={`nav-link${view === v ? ' active' : ''}`} onClick={() => setView(v)}>
                {v === 'dashboard' ? 'Dashboard' : v === 'upload' ? 'Unggah' : v === 'dokumen' ? 'Dokumen' : 'Pengaturan'}
                {v === 'dashboard' && alerts.length > 0 && <span className="nav-badge">{alerts.length}</span>}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {alerts.length > 0 && (
        <div className="ticker">
          <span className="ticker-item">PERINGATAN</span>
          <span className="ticker-sep">×</span>
          {expired.length > 0 && <span className="ticker-item">{expired.length} DOK. KEDALUWARSA</span>}
          {expired.length > 0 && critical.length > 0 && <span className="ticker-sep">×</span>}
          {critical.length > 0 && <span className="ticker-item">{critical.length} DOK. KRITIS (≤30 HARI)</span>}
          {critical.length > 0 && warn.length > 0 && <span className="ticker-sep">×</span>}
          {warn.length > 0 && <span className="ticker-item">{warn.length} DOK. PERINGATAN (≤3 BLN)</span>}
        </div>
      )}

      <main className="main">
        {view === 'dashboard' && <DashboardView docs={docs} loading={loading} onSelect={setSelectedDoc} expired={expired} critical={critical} warn={warn} soon={soon} />}
        {view === 'upload' && <UploadView onDone={() => { loadAll(); setView('dashboard'); }} />}
        {view === 'dokumen' && <DokumenView docs={docs} loading={loading} onSelect={setSelectedDoc} onDelete={loadAll} />}
        {view === 'pengaturan' && <PengaturanView docTypes={docTypes} onDone={loadAll} />}
      </main>

      {selectedDoc && (
        <DocModal doc={selectedDoc} onClose={() => setSelectedDoc(null)} onDelete={() => { loadAll(); setSelectedDoc(null); }} />
      )}
    </>
  );
}

// ─── DASHBOARD ───────────────────────────────────────────────────────────────
function DashboardView({ docs, loading, onSelect, expired, critical, warn, soon }: {
  docs: DocumentWithStatus[]; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
  expired: DocumentWithStatus[]; critical: DocumentWithStatus[];
  warn: DocumentWithStatus[]; soon: DocumentWithStatus[];
}) {
  const statCards = [
    { label: 'Total Dokumen', num: docs.length, sub: 'entri', danger: false },
    { label: 'Kedaluwarsa', num: expired.length, sub: 'sudah lewat', danger: true },
    { label: 'Kritis', num: critical.length, sub: '≤ 30 hari', danger: false },
    { label: 'Peringatan', num: warn.length, sub: '≤ 3 bulan', danger: false },
    { label: 'Segera', num: soon.length, sub: 'sesuai jenis', danger: false },
  ];

  const alertDocs = [...expired, ...critical, ...warn, ...soon];

  return (
    <>
      <div className="section-eyebrow">SPEK-01 — RINGKASAN</div>
      {loading ? (
        <div className="stat-grid">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="stat-card"><div className="skeleton" style={{ height: 48, marginBottom: 8 }} /><div className="skeleton" style={{ height: 12 }} /></div>
          ))}
        </div>
      ) : (
        <div className="stat-grid">
          {statCards.map((s, i) => (
            <div key={i} className={`stat-card${s.danger ? ' danger' : ''}`}>
              <div style={{ fontFamily: 'var(--mono)', fontSize: '0.58rem', letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 8, opacity: 0.5 }}>0{i + 1}</div>
              <div className="stat-num">{s.num}</div>
              <div className="stat-label">{s.label}</div>
              <div className="stat-num-label">{s.sub}</div>
            </div>
          ))}
        </div>
      )}

      <div className="section-eyebrow">SPEK-02 — DOKUMEN PERLU PERHATIAN</div>
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Daftar Peringatan</span>
          <span className="chip chip-expired">{alertDocs.length} entri</span>
        </div>
        {alertDocs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">✓</div>
            <div className="empty-label">Semua dokumen aman</div>
          </div>
        ) : (
          alertDocs.map(doc => <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />)
        )}
      </div>
    </>
  );
}

// ─── DOC ROW ─────────────────────────────────────────────────────────────────
function DocRow({ doc, onClick }: { doc: DocumentWithStatus; onClick: () => void }) {
  const dotClass = `doc-dot dot-${doc.status.toLowerCase()}`;
  const daysClass = `doc-days days-${doc.status.toLowerCase()}`;
  return (
    <div className="doc-row" onClick={onClick}>
      <div className={dotClass} />
      <div className="doc-name">{doc.person_name}</div>
      <div className="doc-meta">{doc.doc_type}{doc.doc_number ? ` · ${doc.doc_number}` : ''}</div>
      <div className="doc-meta">{formatDate(doc.expiry_date)}</div>
      <div className={daysClass}>{daysLeftLabel(doc.days_left)}</div>
      <span className={`chip chip-${doc.status.toLowerCase()}`}>{statusLabel(doc.status)}</span>
    </div>
  );
}

// ─── UPLOAD ───────────────────────────────────────────────────────────────────
function UploadView({ onDone }: { onDone: () => void }) {
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ inserted: number; skipped: any[] } | null>(null);
  const [fileB64, setFileB64] = useState<string>('');

  const ROLES = [
    { value: '', label: '— Abaikan —' },
    { value: 'nama', label: 'Nama' },
    { value: 'jenis', label: 'Jenis Dokumen' },
    { value: 'nomor', label: 'Nomor Dokumen' },
    { value: 'tanggal_terbit', label: 'Tanggal Terbit' },
    { value: 'tanggal_exp', label: 'Tanggal Kedaluwarsa' },
    { value: 'catatan', label: 'Catatan' },
  ];

  async function handleFile(f: File) {
    setFile(f);
    setResult(null);
    setLoading(true);
    const form = new FormData();
    form.append('file', f);
    const res = await fetch('/api/upload', { method: 'POST', body: form });
    const data = await res.json();
    setPreview(data);
    setMapping(data.mapping ?? {});
    // Store base64 for confirm
    const buf = await f.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    setFileB64(btoa(binary));
    setLoading(false);
  }

  async function handleConfirm() {
    setLoading(true);
    const res = await fetch('/api/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_b64: fileB64, mapping, mode }),
    });
    const data = await res.json();
    setResult(data);
    setLoading(false);
    if (data.inserted > 0) setTimeout(onDone, 2000);
  }

  if (result) return (
    <div>
      <div className="section-eyebrow">HASIL IMPOR</div>
      <div className="panel">
        <div className="panel-body" style={{ padding: 24 }}>
          <div className="spec-row"><span className="spec-label">Berhasil disimpan</span><span className="spec-value" style={{ color: 'var(--green)' }}>{result.inserted} baris</span></div>
          <div className="spec-row"><span className="spec-label">Dilewati</span><span className="spec-value">{result.skipped?.length ?? 0} baris</span></div>
          {result.skipped?.length > 0 && (
            <div style={{ marginTop: 16 }}>
              {result.skipped.slice(0, 10).map((s: any, i: number) => (
                <div key={i} className="issue-card"><div className="issue-type error">Baris {s.row}</div><div className="issue-msg">{s.reason}</div></div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 20 }}>
            <button className="btn" onClick={onDone}>Kembali ke Dashboard</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div className="section-eyebrow">SPEK-03 — UNGGAH MASTER DATA</div>
      {!file && (
        <div
          className={`drop-zone${drag ? ' drag-over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
          onClick={() => document.getElementById('file-input')?.click()}
        >
          <div className="drop-icon">📄</div>
          <div className="drop-label">Klik atau seret file Excel ke sini</div>
          <div className="drop-hint">.xlsx — sheet aktif pertama yang akan dibaca</div>
          <input id="file-input" type="file" accept=".xlsx" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </div>
      )}

      {loading && <div style={{ padding: 24, textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '0.7rem', color: 'var(--muted)' }}>Memproses file...</div>}

      {preview && !loading && (
        <>
          <div className="panel" style={{ marginTop: 24 }}>
            <div className="panel-header">
              <span className="panel-title">Pemetaan Kolom — {file?.name}</span>
              <span className="doc-meta">{preview.total_rows} baris data</span>
            </div>
            <div style={{ padding: '12px 20px' }}>
              {preview.columns?.map((col: any) => (
                <div key={col.name} className="mapping-row">
                  <div className="mapping-col-name">{col.name}<span style={{ color: 'var(--muted)', marginLeft: 6 }}>({col.empty_count} kosong)</span></div>
                  <select className="mapping-select" value={mapping[col.name] ?? ''} onChange={e => setMapping(m => ({ ...m, [col.name]: e.target.value }))}>
                    {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {preview.issues?.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div className="section-eyebrow">ISU TERDETEKSI</div>
              {preview.issues.slice(0, 20).map((iss: any, i: number) => (
                <div key={i} className="issue-card">
                  <div className={`issue-type${iss.type === 'invalid_date' || iss.type === 'missing_date' ? ' error' : ''}`}>{iss.type.replace('_', ' ').toUpperCase()}</div>
                  <div className="issue-msg">{iss.message}</div>
                </div>
              ))}
            </div>
          )}

          <div className="panel" style={{ marginTop: 20 }}>
            <div className="panel-header"><span className="panel-title">Preview 20 Baris Pertama</span></div>
            <div className="table-scroll">
              <table>
                <thead><tr>{preview.columns?.map((c: any) => <th key={c.name}>{c.name}</th>)}</tr></thead>
                <tbody>
                  {preview.preview_rows?.slice(0, 20).map((row: any, i: number) => (
                    <tr key={i}>{preview.columns?.map((c: any) => <td key={c.name} className="td-mono">{row[c.name] ?? '-'}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ marginTop: 20, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className={`filter-btn${mode === 'append' ? ' on' : ''}`} onClick={() => setMode('append')}>Tambahkan</button>
              <button className={`filter-btn${mode === 'replace' ? ' on' : ''}`} onClick={() => setMode('replace')}>Ganti Semua</button>
            </div>
            <button className="btn btn-red" onClick={handleConfirm} disabled={loading}>
              {loading ? 'Menyimpan...' : 'Simpan ke Database'}
            </button>
            <button className="btn btn-outline" onClick={() => { setFile(null); setPreview(null); }}>Batal</button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── DOKUMEN ──────────────────────────────────────────────────────────────────
function DokumenView({ docs, loading, onSelect, onDelete }: {
  docs: DocumentWithStatus[]; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
  onDelete: () => void;
}) {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const types = Array.from(new Set(docs.map(d => d.doc_type)));

  const filtered = docs.filter(d => {
    const matchQ = !q || d.person_name.toLowerCase().includes(q.toLowerCase()) || (d.doc_number ?? '').toLowerCase().includes(q.toLowerCase());
    const matchS = !statusFilter || d.status === statusFilter;
    const matchT = !typeFilter || d.doc_type === typeFilter;
    return matchQ && matchS && matchT;
  });

  return (
    <div>
      <div className="section-eyebrow">SPEK-04 — SEMUA DOKUMEN</div>
      <div className="toolbar">
        <input className="search-input" placeholder="Cari nama / nomor..." value={q} onChange={e => setQ(e.target.value)} />
        <button className={`filter-btn${!statusFilter ? ' on' : ''}`} onClick={() => setStatusFilter('')}>Semua</button>
        {(['EXPIRED', 'CRITICAL', 'WARN', 'SOON', 'OK'] as const).map(s => (
          <button key={s} className={`filter-btn${statusFilter === s ? ' on' : ''}`} onClick={() => setStatusFilter(statusFilter === s ? '' : s)}>{statusLabel(s)}</button>
        ))}
      </div>
      {types.length > 0 && (
        <div className="toolbar" style={{ marginTop: 0, marginBottom: 16 }}>
          <button className={`filter-btn btn-sm${!typeFilter ? ' on' : ''}`} onClick={() => setTypeFilter('')}>Semua Jenis</button>
          {types.map(t => <button key={t} className={`filter-btn btn-sm${typeFilter === t ? ' on' : ''}`} onClick={() => setTypeFilter(typeFilter === t ? '' : t)}>{t}</button>)}
        </div>
      )}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Daftar Dokumen</span>
          <span className="doc-meta">{filtered.length} dari {docs.length} entri</span>
        </div>
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => <div key={i} className="doc-row"><div className="skeleton" style={{ flex: 1, height: 20 }} /></div>)
        ) : filtered.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">🗂</div><div className="empty-label">Tidak ada dokumen</div></div>
        ) : (
          filtered.map(doc => <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />)
        )}
      </div>
    </div>
  );
}

// ─── PENGATURAN ───────────────────────────────────────────────────────────────
function PengaturanView({ docTypes, onDone }: { docTypes: DocType[]; onDone: () => void }) {
  const [types, setTypes] = useState(docTypes);
  const [form, setForm] = useState({ name: '', warn_months: 3 });
  const [loading, setLoading] = useState(false);

  useEffect(() => { setTypes(docTypes); }, [docTypes]);

  async function add() {
    if (!form.name) return;
    setLoading(true);
    await fetch('/api/doc-types', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    setForm({ name: '', warn_months: 3 });
    onDone();
    setLoading(false);
  }

  async function del(id: string) {
    await fetch('/api/doc-types', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    onDone();
  }

  return (
    <div>
      <div className="section-eyebrow">SPEK-05 — JENIS DOKUMEN</div>
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-header"><span className="panel-title">Tambah Jenis Dokumen</span></div>
        <div style={{ padding: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Nama Jenis</label>
            <input className="form-input" style={{ width: 200 }} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="mis. SIM A" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Peringatan (bulan sebelum)</label>
            <input className="form-input" style={{ width: 100 }} type="number" min={1} max={24} value={form.warn_months} onChange={e => setForm(f => ({ ...f, warn_months: Number(e.target.value) }))} />
          </div>
          <button className="btn" onClick={add} disabled={loading}>+ Tambah</button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><span className="panel-title">Daftar Jenis</span></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Nama</th><th>Peringatan</th><th></th></tr></thead>
            <tbody>
              {types.map(t => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="td-mono">{t.warn_months} bulan sebelum</td>
                  <td><button className="btn btn-sm" style={{ background: 'transparent', color: 'var(--red)', border: '1px solid var(--red)' }} onClick={() => del(t.id)}>Hapus</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── DOC MODAL ────────────────────────────────────────────────────────────────
function DocModal({ doc, onClose, onDelete }: { doc: DocumentWithStatus; onClose: () => void; onDelete: () => void }) {
  async function handleDelete() {
    if (!confirm('Hapus dokumen ini?')) return;
    await fetch('/api/documents', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: doc.id }) });
    onDelete();
  }

  return (
    <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-header">
          <div className="modal-title">{doc.person_name}</div>
          <span className={`chip chip-${doc.status.toLowerCase()}`}>{statusLabel(doc.status)}</span>
        </div>
        <div className="modal-body">
          {[
            { label: 'Jenis Dokumen', value: doc.doc_type },
            { label: 'Nomor', value: doc.doc_number ?? '-' },
            { label: 'Tanggal Terbit', value: formatDate(doc.issue_date) },
            { label: 'Tanggal Kedaluwarsa', value: formatDate(doc.expiry_date) },
            { label: 'Sisa Waktu', value: daysLeftLabel(doc.days_left) },
            { label: 'Catatan', value: doc.notes ?? '-' },
          ].map(r => (
            <div key={r.label} className="spec-row">
              <span className="spec-label">{r.label}</span>
              <span className="spec-value">{r.value}</span>
            </div>
          ))}
        </div>
        <div className="modal-footer">
          <button className="btn btn-outline btn-sm" onClick={onClose}>Tutup</button>
          <button className="btn btn-red btn-sm" onClick={handleDelete}>Hapus</button>
        </div>
      </div>
    </div>
  );
}
