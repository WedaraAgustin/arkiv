'use client';
import { useState, useEffect, useCallback } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/lib/supabase';
import type {
  DocumentRow, DocumentWithStatus, Ship, UploadPreview,
} from '@/lib/types';
import { enrichDocuments, statusLabel, formatDate, daysLeftLabel } from '@/lib/utils';

type View = 'dashboard' | 'upload' | 'dokumen' | 'kapal';

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await getBrowserSupabase().auth.getSession();
  const token = data.session?.access_token;
  return fetch(path, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, init);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      (data as { error?: string } | null)?.error ?? `Permintaan gagal (${res.status}).`,
    );
  }
  return data as T;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [view, setView] = useState<View>('dashboard');
  const [docs, setDocs] = useState<DocumentWithStatus[]>([]);
  const [ships, setShips] = useState<Ship[]>([]);
  const [totalDocs, setTotalDocs] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<DocumentWithStatus | null>(null);

  useEffect(() => {
    let supabase;
    try {
      supabase = getBrowserSupabase();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Konfigurasi Supabase bermasalah.');
      setAuthLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setAuthLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [docsRes, shipsRes] = await Promise.all([
        apiJson<{ data: DocumentRow[]; total: number }>('/api/documents?limit=500'),
        apiJson<Ship[]>('/api/ships'),
      ]);
      setDocs(enrichDocuments(docsRes.data));
      setTotalDocs(docsRes.total);
      setShips(shipsRes);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) loadAll();
  }, [session, loadAll]);

  if (authLoading) {
    return (
      <main className="main">
        <div className="empty-state"><div className="empty-label">Memuat…</div></div>
      </main>
    );
  }

  if (!session) {
    return <LoginView configError={authError} />;
  }

  const alerts = docs.filter((d) => d.status !== 'OK');
  const expired = docs.filter((d) => d.status === 'EXPIRED');
  const critical = docs.filter((d) => d.status === 'CRITICAL');
  const warn = docs.filter((d) => d.status === 'WARN');
  const soon = docs.filter((d) => d.status === 'SOON');

  async function handleLogout() {
    await getBrowserSupabase().auth.signOut();
    setDocs([]);
    setShips([]);
    setSelectedDoc(null);
  }

  return (
    <>
      <nav className="nav">
        <div className="nav-inner">
          <div className="nav-brand">ARK<span>IV</span></div>
          <div className="nav-links">
            {(['dashboard', 'upload', 'dokumen', 'kapal'] as View[]).map((v) => (
              <button
                key={v}
                type="button"
                className={`nav-link${view === v ? ' active' : ''}`}
                onClick={() => setView(v)}
              >
                {v === 'dashboard' ? 'Dashboard' : v === 'upload' ? 'Unggah' : v === 'dokumen' ? 'Dokumen' : 'Kapal'}
                {v === 'dashboard' && alerts.length > 0 && (
                  <span className="nav-badge">{alerts.length}</span>
                )}
              </button>
            ))}
            <button type="button" className="nav-link" onClick={handleLogout}>
              Keluar
            </button>
          </div>
        </div>
      </nav>

      {alerts.length > 0 && !loadError && (
        <div className="ticker">
          <span className="ticker-item">PERINGATAN</span>
          <span className="ticker-sep">×</span>
          {expired.length > 0 && <span className="ticker-item">{expired.length} DOK. KEDALUWARSA</span>}
          {expired.length > 0 && critical.length > 0 && <span className="ticker-sep">×</span>}
          {critical.length > 0 && <span className="ticker-item">{critical.length} DOK. KRITIS (≤30 HARI)</span>}
          {critical.length > 0 && warn.length > 0 && <span className="ticker-sep">×</span>}
          {warn.length > 0 && <span className="ticker-item">{warn.length} DOK. PERINGATAN (≤90 HARI)</span>}
        </div>
      )}

      <main className="main">
        {loadError ? (
          <div className="panel" role="alert">
            <div className="panel-header"><span className="panel-title">Gagal memuat data</span></div>
            <div style={{ padding: 24 }}>
              <p className="issue-msg" style={{ marginBottom: 16 }}>{loadError}</p>
              <button type="button" className="btn" onClick={loadAll}>Coba Lagi</button>
            </div>
          </div>
        ) : (
          <>
            {totalDocs > docs.length && (
              <p className="issue-msg" role="status" style={{ marginBottom: 16 }}>
                Menampilkan {docs.length} dari {totalDocs} dokumen (paling dekat kedaluwarsa dulu).
              </p>
            )}
            {view === 'dashboard' && (
              <DashboardView
                docs={docs} loading={loading} onSelect={setSelectedDoc}
                expired={expired} critical={critical} warn={warn} soon={soon}
              />
            )}
            {view === 'upload' && (
              <UploadView onDone={() => { loadAll(); setView('dashboard'); }} />
            )}
            {view === 'dokumen' && (
              <DokumenView docs={docs} ships={ships} loading={loading} onSelect={setSelectedDoc} />
            )}
            {view === 'kapal' && <KapalView ships={ships} onDone={loadAll} />}
          </>
        )}
      </main>

      {selectedDoc && (
        <DocModal
          doc={selectedDoc}
          onClose={() => setSelectedDoc(null)}
          onDelete={() => { loadAll(); setSelectedDoc(null); }}
        />
      )}
    </>
  );
}

// ─── LOGIN ────────────────────────────────────────────────────────────────────
function LoginView({ configError }: { configError: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(configError);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { error: err } = await getBrowserSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (err) setError('Email atau password salah.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="main">
      <div className="login-wrap">
        <div className="section-eyebrow">ARKIV — MASUK</div>
        <div className="panel">
          <div className="panel-header"><span className="panel-title">Login</span></div>
          <form onSubmit={handleLogin} style={{ padding: 24 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">Email</label>
              <input
                id="login-email" className="form-input" type="email" required
                autoComplete="username" value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="login-password">Password</label>
              <input
                id="login-password" className="form-input" type="password" required
                autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && (
              <p className="error-banner" role="alert">{error}</p>
            )}
            <button type="submit" className="btn" disabled={loading} style={{ width: '100%', justifyContent: 'center' }}>
              {loading ? 'Memproses…' : 'Masuk'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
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
    { label: 'Peringatan', num: warn.length, sub: '≤ 90 hari', danger: false },
    { label: 'Segera', num: soon.length, sub: '≤ 180 hari', danger: false },
  ];
  const alertDocs = [...expired, ...critical, ...warn, ...soon];

  return (
    <>
      <div className="section-eyebrow">SPEK-01 — RINGKASAN</div>
      {loading ? (
        <div className="stat-grid">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="stat-card">
              <div className="skeleton" style={{ height: 48, marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 12 }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="stat-grid">
          {statCards.map((s, i) => (
            <div key={s.label} className={`stat-card${s.danger ? ' danger' : ''}`}>
              <div style={{ fontFamily: 'var(--mono)', fontSize: '0.58rem', letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 8, opacity: 0.5 }}>
                0{i + 1}
              </div>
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
        {loading ? (
          <div className="empty-state"><div className="empty-label">Memuat…</div></div>
        ) : alertDocs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">✓</div>
            <div className="empty-label">
              {docs.length === 0 ? 'Belum ada dokumen' : 'Semua dokumen aman'}
            </div>
          </div>
        ) : (
          alertDocs.map((doc) => (
            <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />
          ))
        )}
      </div>
    </>
  );
}

// ─── DOC ROW ──────────────────────────────────────────────────────────────────
function DocRow({ doc, onClick }: { doc: DocumentWithStatus; onClick: () => void }) {
  const crewName = doc.crew?.name ?? '-';
  const shipName = doc.crew?.ships?.name;
  return (
    <button type="button" className="doc-row doc-row-btn" onClick={onClick}>
      <span className={`doc-dot dot-${doc.status.toLowerCase()}`} aria-hidden="true" />
      <span className="doc-name">{crewName}</span>
      <span className="doc-meta">
        {doc.jenis}{doc.nomor ? ` · ${doc.nomor}` : ''}{shipName ? ` · ${shipName}` : ''}
      </span>
      <span className="doc-meta">{formatDate(doc.berlaku)}</span>
      <span className={`doc-days days-${doc.status.toLowerCase()}`}>
        {daysLeftLabel(doc.days_left)}
      </span>
      <span className={`chip chip-${doc.status.toLowerCase()}`}>
        {statusLabel(doc.status)}
      </span>
    </button>
  );
}

// ─── UPLOAD ───────────────────────────────────────────────────────────────────
const ROLES = [
  { value: '', label: '— Abaikan —' },
  { value: 'nama', label: 'Nama Crew' },
  { value: 'kapal', label: 'Kapal' },
  { value: 'jabatan', label: 'Jabatan' },
  { value: 'nik', label: 'NIK' },
  { value: 'jenis', label: 'Jenis Dokumen' },
  { value: 'nomor', label: 'Nomor Dokumen' },
  { value: 'penerbit', label: 'Penerbit' },
  { value: 'terbit', label: 'Tanggal Terbit' },
  { value: 'berlaku', label: 'Tanggal Berlaku / Kedaluwarsa' },
  { value: 'ket', label: 'Keterangan' },
];

function UploadView({ onDone }: { onDone: () => void }) {
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    inserted: number;
    skipped: { row: number; reason: string }[];
    warning?: string;
  } | null>(null);
  const [fileB64, setFileB64] = useState('');

  async function handleFile(f: File) {
    setError('');
    setResult(null);
    if (!f.name.toLowerCase().endsWith('.xlsx')) {
      setError('Hanya file .xlsx yang diterima.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setError('File terlalu besar. Maksimum 5 MB.');
      return;
    }
    setFile(f);
    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', f);
      const data = await apiJson<UploadPreview>('/api/upload', { method: 'POST', body: form });
      setPreview(data);
      setMapping(data.mapping ?? {});
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      setFileB64(btoa(binary));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membaca file.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    if (mode === 'replace' && !confirm(
      'Mode Ganti Semua: dokumen lama dihapus setelah data baru berhasil disimpan. Lanjutkan?',
    )) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiJson<{
        inserted: number;
        skipped: { row: number; reason: string }[];
        warning?: string;
      }>('/api/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_b64: fileB64, mapping, mode }),
      });
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impor gagal.');
    } finally {
      setLoading(false);
    }
  }

  if (result) return (
    <div>
      <div className="section-eyebrow">HASIL IMPOR</div>
      <div className="panel">
        <div style={{ padding: 24 }}>
          <div className="spec-row">
            <span className="spec-label">Berhasil disimpan</span>
            <span className="spec-value" style={{ color: 'var(--green)' }}>{result.inserted} baris</span>
          </div>
          <div className="spec-row">
            <span className="spec-label">Dilewati</span>
            <span className="spec-value">{result.skipped.length} baris</span>
          </div>
          {result.warning && <p className="error-banner" role="alert">{result.warning}</p>}
          {result.skipped.length > 0 && (
            <div style={{ marginTop: 16 }}>
              {result.skipped.slice(0, 10).map((s) => (
                <div key={s.row} className="issue-card">
                  <div className="issue-type error">Baris {s.row}</div>
                  <div className="issue-msg">{s.reason}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 20 }}>
            <button type="button" className="btn" onClick={onDone}>Kembali ke Dashboard</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div className="section-eyebrow">SPEK-03 — UNGGAH MASTER DATA</div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {!preview && (
        <div
          className={`drop-zone${drag ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault(); setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f) handleFile(f);
          }}
        >
          <div className="drop-icon" aria-hidden="true">📄</div>
          <div className="drop-label">Seret file Excel ke sini</div>
          <div className="drop-hint">.xlsx, maksimum 5 MB — sheet pertama yang dibaca</div>
          <label className="btn" htmlFor="file-input" style={{ marginTop: 16, cursor: 'pointer' }}>
            Pilih File
          </label>
          <input
            id="file-input" type="file" accept=".xlsx" className="visually-hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
        </div>
      )}

      {loading && (
        <div style={{ padding: 24, textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '0.7rem', color: 'var(--muted)' }}>
          Memproses file…
        </div>
      )}

      {preview && !loading && (
        <>
          <div className="panel" style={{ marginTop: 24 }}>
            <div className="panel-header">
              <span className="panel-title">Pemetaan Kolom — {file?.name}</span>
              <span className="doc-meta">{preview.total_rows} baris data</span>
            </div>
            <div style={{ padding: '12px 20px' }}>
              {preview.columns.map((col, i) => (
                <div key={col.name} className="mapping-row">
                  <label className="mapping-col-name" htmlFor={`mapping-${i}`}>
                    {col.name}
                    <span style={{ color: 'var(--muted)', marginLeft: 6 }}>({col.empty_count} kosong)</span>
                  </label>
                  <select
                    id={`mapping-${i}`} className="mapping-select"
                    value={mapping[col.name] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [col.name]: e.target.value }))}
                  >
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {preview.issues.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div className="section-eyebrow">ISU TERDETEKSI</div>
              {preview.issues.slice(0, 20).map((iss, i) => (
                <div key={i} className="issue-card">
                  <div className={`issue-type${iss.type === 'invalid_date' || iss.type === 'missing_date' || iss.type === 'missing_name' ? ' error' : ''}`}>
                    {iss.type.replace('_', ' ').toUpperCase()}
                  </div>
                  <div className="issue-msg">{iss.message}</div>
                </div>
              ))}
            </div>
          )}

          <div className="panel" style={{ marginTop: 20 }}>
            <div className="panel-header"><span className="panel-title">Preview 20 Baris Pertama</span></div>
            <div className="table-scroll">
              <table>
                <thead><tr>{preview.columns.map((c) => <th key={c.name}>{c.name}</th>)}</tr></thead>
                <tbody>
                  {preview.preview_rows.slice(0, 20).map((row, i) => (
                    <tr key={i}>
                      {preview.columns.map((c) => (
                        <td key={c.name} className="td-mono">{row[c.name] ?? '-'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ marginTop: 20, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }} role="group" aria-label="Mode impor">
              <button type="button" className={`filter-btn${mode === 'append' ? ' on' : ''}`} onClick={() => setMode('append')}>Tambahkan</button>
              <button type="button" className={`filter-btn${mode === 'replace' ? ' on' : ''}`} onClick={() => setMode('replace')}>Ganti Semua</button>
            </div>
            <button type="button" className="btn btn-red" onClick={handleConfirm} disabled={loading}>
              {loading ? 'Menyimpan…' : 'Simpan ke Database'}
            </button>
            <button
              type="button" className="btn btn-outline"
              onClick={() => { setFile(null); setPreview(null); setError(''); }}
            >
              Batal
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── DOKUMEN ──────────────────────────────────────────────────────────────────
function DokumenView({ docs, ships, loading, onSelect }: {
  docs: DocumentWithStatus[]; ships: Ship[]; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
}) {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [shipFilter, setShipFilter] = useState('');
  const types = Array.from(new Set(docs.map((d) => d.jenis)));

  const filtered = docs.filter((d) => {
    const needle = q.toLowerCase();
    const matchQ = !q
      || (d.crew?.name ?? '').toLowerCase().includes(needle)
      || (d.nomor ?? '').toLowerCase().includes(needle)
      || d.jenis.toLowerCase().includes(needle)
      || (d.crew?.ships?.name ?? '').toLowerCase().includes(needle);
    const matchS = !statusFilter || d.status === statusFilter;
    const matchT = !typeFilter || d.jenis === typeFilter;
    const matchShip = !shipFilter || d.crew?.ship_id === shipFilter;
    return matchQ && matchS && matchT && matchShip;
  });

  return (
    <div>
      <div className="section-eyebrow">SPEK-04 — SEMUA DOKUMEN</div>
      <div className="toolbar">
        <label className="form-label" htmlFor="doc-search" style={{ marginBottom: 0 }}>Cari</label>
        <input
          id="doc-search" className="search-input" placeholder="Nama crew / nomor / jenis / kapal…"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
        <label className="form-label" htmlFor="doc-ship" style={{ marginBottom: 0 }}>Kapal</label>
        <select
          id="doc-ship" className="mapping-select" value={shipFilter}
          onChange={(e) => setShipFilter(e.target.value)}
        >
          <option value="">Semua Kapal</option>
          {ships.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {(['EXPIRED', 'CRITICAL', 'WARN', 'SOON', 'OK'] as const).map((s) => (
          <button
            key={s} type="button"
            className={`filter-btn${statusFilter === s ? ' on' : ''}`}
            onClick={() => setStatusFilter(statusFilter === s ? '' : s)}
          >
            {statusLabel(s)}
          </button>
        ))}
      </div>
      {types.length > 0 && (
        <div className="toolbar" style={{ marginTop: 0, marginBottom: 16 }}>
          <button type="button" className={`filter-btn btn-sm${!typeFilter ? ' on' : ''}`} onClick={() => setTypeFilter('')}>Semua Jenis</button>
          {types.map((t) => (
            <button
              key={t} type="button"
              className={`filter-btn btn-sm${typeFilter === t ? ' on' : ''}`}
              onClick={() => setTypeFilter(typeFilter === t ? '' : t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Daftar Dokumen</span>
          <span className="doc-meta">{filtered.length} dari {docs.length} entri</span>
        </div>
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="doc-row"><div className="skeleton" style={{ flex: 1, height: 20 }} /></div>
          ))
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">🗂</div>
            <div className="empty-label">Tidak ada dokumen</div>
          </div>
        ) : (
          filtered.map((doc) => (
            <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />
          ))
        )}
      </div>
    </div>
  );
}

// ─── KAPAL ────────────────────────────────────────────────────────────────────
function KapalView({ ships, onDone }: { ships: Ship[]; onDone: () => void }) {
  const [form, setForm] = useState({ name: '', flag: '', type: '' });
  const [editing, setEditing] = useState<Ship | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setLoading(true);
    setError('');
    try {
      await apiJson('/api/ships', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { id: editing.id, ...form } : form),
      });
      setForm({ name: '', flag: '', type: '' });
      setEditing(null);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kapal.');
    } finally {
      setLoading(false);
    }
  }

  async function del(ship: Ship) {
    if (!confirm(
      `Hapus kapal "${ship.name}"? Semua crew dan dokumen kapal ini ikut terhapus.`,
    )) return;
    setError('');
    try {
      await apiJson('/api/ships', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ship.id }),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kapal.');
    }
  }

  return (
    <div>
      <div className="section-eyebrow">SPEK-05 — KAPAL</div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-header">
          <span className="panel-title">{editing ? `Ubah Kapal — ${editing.name}` : 'Tambah Kapal'}</span>
        </div>
        <form
          onSubmit={save}
          style={{ padding: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}
        >
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-name">Nama Kapal</label>
            <input
              id="ship-name" className="form-input" style={{ width: 220 }} required
              value={form.name} placeholder="mis. MV Nusantara"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-flag">Bendera</label>
            <input
              id="ship-flag" className="form-input" style={{ width: 140 }}
              value={form.flag} placeholder="mis. Indonesia"
              onChange={(e) => setForm({ ...form, flag: e.target.value })}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-type">Tipe</label>
            <input
              id="ship-type" className="form-input" style={{ width: 160 }}
              value={form.type} placeholder="mis. Bulk Carrier"
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            />
          </div>
          <button type="submit" className="btn" disabled={loading}>
            {editing ? 'Simpan' : '+ Tambah'}
          </button>
          {editing && (
            <button
              type="button" className="btn btn-outline"
              onClick={() => { setEditing(null); setForm({ name: '', flag: '', type: '' }); }}
            >
              Batal
            </button>
          )}
        </form>
      </div>

      <div className="panel">
        <div className="panel-header"><span className="panel-title">Daftar Kapal</span></div>
        {ships.length === 0 ? (
          <div className="empty-state"><div className="empty-label">Belum ada kapal</div></div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Nama</th><th>Bendera</th><th>Tipe</th><th><span className="visually-hidden">Aksi</span></th></tr></thead>
              <tbody>
                {ships.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.flag ?? '-'}</td>
                    <td>{s.type ?? '-'}</td>
                    <td>
                      <button
                        type="button" className="btn btn-sm btn-outline" style={{ marginRight: 8 }}
                        onClick={() => {
                          setEditing(s);
                          setForm({ name: s.name, flag: s.flag ?? '', type: s.type ?? '' });
                        }}
                      >
                        Ubah
                      </button>
                      <button
                        type="button" className="btn btn-sm"
                        style={{ background: 'transparent', color: 'var(--red)', border: '1px solid var(--red)' }}
                        onClick={() => del(s)}
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── DOC MODAL ────────────────────────────────────────────────────────────────
function DocModal({ doc, onClose, onDelete }: {
  doc: DocumentWithStatus; onClose: () => void; onDelete: () => void;
}) {
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleDelete() {
    if (!confirm('Hapus dokumen ini?')) return;
    setDeleting(true);
    setError('');
    try {
      await apiJson('/api/documents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: doc.id }),
      });
      onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus dokumen.');
      setDeleting(false);
    }
  }

  const rows = [
    { label: 'Nama Crew', value: doc.crew?.name ?? '-' },
    { label: 'Kapal', value: doc.crew?.ships?.name ?? '-' },
    { label: 'Jabatan', value: doc.crew?.jabatan ?? '-' },
    { label: 'NIK', value: doc.crew?.nik ?? '-' },
    { label: 'Jenis Dokumen', value: doc.jenis },
    { label: 'Nomor', value: doc.nomor ?? '-' },
    { label: 'Penerbit', value: doc.penerbit ?? '-' },
    { label: 'Tanggal Terbit', value: formatDate(doc.terbit) },
    { label: 'Berlaku Sampai', value: formatDate(doc.berlaku) },
    { label: 'Sisa Waktu', value: daysLeftLabel(doc.days_left) },
    { label: 'Keterangan', value: doc.ket ?? '-' },
    { label: 'Sumber', value: doc.sumber ?? '-' },
  ];

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Dokumen ${doc.jenis} ${doc.crew?.name ?? ''}`}>
        <div className="modal-header">
          <div className="modal-title">{doc.crew?.name ?? 'Dokumen'}</div>
          <span className={`chip chip-${doc.status.toLowerCase()}`}>{statusLabel(doc.status)}</span>
        </div>
        <div className="modal-body">
          {error && <p className="error-banner" role="alert">{error}</p>}
          {rows.map((r) => (
            <div key={r.label} className="spec-row">
              <span className="spec-label">{r.label}</span>
              <span className="spec-value">{r.value}</span>
            </div>
          ))}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} autoFocus>
            Tutup
          </button>
          <button type="button" className="btn btn-red btn-sm" onClick={handleDelete} disabled={deleting}>
            {deleting ? 'Menghapus…' : 'Hapus'}
          </button>
        </div>
      </div>
    </div>
  );
}
