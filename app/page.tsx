'use client';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/lib/supabase';
import type {
  DocumentRow, DocumentWithStatus, Ship, UploadPreview, AlertStatus,
} from '@/lib/types';
import { enrichDocuments, formatDate } from '@/lib/utils';
import {
  buildAlerts, summarizeAlerts, isAlert, isPassport,
  warningWindowDays, alertLevel, alertReason,
} from '@/lib/alerts';
import {
  DAY_NAMES_ID, addMonths, longDateID, monthLabel, monthMatrix, todayISO,
} from '@/lib/calendar';
import { groupCrew, type CrewGroup } from '@/lib/crew';
import {
  REPORT_HEADERS, REPORT_SCOPE_LABEL, countByStatus, filterReportDocs,
  reportRows, type ReportScope,
} from '@/lib/report';

type View = 'beranda' | 'dokumen' | 'upload' | 'kapal' | 'profil'
  | 'kru' | 'kalender' | 'laporan';
type StatusFilter = '' | 'ALERT' | AlertStatus;

const STATUS_LABEL: Record<AlertStatus, string> = {
  EXPIRED: 'Lewat', CRITICAL: 'Kritis', WARN: 'Perhatian', SOON: 'Segera', OK: 'Aman',
};
const STATUS_COLOR: Record<AlertStatus, string> = {
  EXPIRED: 'var(--expired)', CRITICAL: 'var(--critical)', WARN: 'var(--warn)',
  SOON: 'var(--soon)', OK: 'var(--ok)',
};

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

// ─── Ikon SVG inline ──────────────────────────────────────────────────────────
function Ico({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const AnchorIco = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#4a3600"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="5" r="3" /><path d="M12 8v13M5 12H2a10 10 0 0 0 20 0h-3" />
  </svg>
);
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6',
  upload: 'M12 16V4m0 0 4 4m-4-4L8 8M4 20h16',
  ship: 'M4 16l1.5 4h13L20 16M2 16h20M12 16V6m0 0H7m5 0h5M7 6v4h10V6',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  chev: 'm9 6 6 6-6 6',
  shield: 'M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10zM9 11.5l2 2 4-4',
  plus: 'M12 5v14M5 12h14',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  report: 'M3 3v18h18M8 17v-6M13 17V7M18 17v-9',
  download: 'M12 4v12m0 0 4-4m-4 4-4-4M4 20h16',
  printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  chevL: 'm15 6-6 6 6 6',
  x: 'M18 6 6 18M6 6l12 12',
};

function Ring({ pct, color, size = 64, children }: {
  pct: number; color: string; size?: number; children: React.ReactNode;
}) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <span className={size > 60 ? 'ring' : 'days-ring'} style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="6"
          strokeLinecap="round" strokeDasharray={`${c * filled} ${c}`} />
      </svg>
      {children}
    </span>
  );
}

function daysShort(days: number): { big: string; small: string } {
  if (days < 0) return { big: String(Math.abs(days)), small: 'hari lewat' };
  if (days === 0) return { big: '0', small: 'hari ini' };
  return { big: String(days), small: 'hari lagi' };
}

const READ_ALERTS_KEY = 'arkiv-read-alerts';
function alertKey(doc: DocumentWithStatus): string {
  return `${doc.id}:${doc.status}`;
}
function loadReadAlerts(): Set<string> {
  try {
    const raw = window.localStorage.getItem(READ_ALERTS_KEY);
    const arr = raw ? JSON.parse(raw) as unknown : [];
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

// ─── User / avatar ────────────────────────────────────────────────────────────
function metaString(user: User | null, keys: string[]): string {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  for (const k of keys) {
    const v = meta[k];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return '';
}
function displayNameOf(user: User | null): string {
  return metaString(user, ['display_name', 'full_name', 'name']) || 'Admin';
}
function avatarOf(user: User | null): string {
  const v = metaString(user, ['avatar_url']);
  return v.startsWith('data:image/') || v.startsWith('https://') ? v : '';
}
function Avatar({ user, size = 56, className = 'profile-avatar' }: {
  user: User | null; size?: number; className?: string;
}) {
  const src = avatarOf(user);
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`${className} avatar-img`} src={src} alt="Foto profil"
      width={size} height={size} />;
  }
  return (
    <span className={className} style={{ width: size, height: size }}>
      <Ico d={ICONS.user} size={Math.round(size * 0.5)} />
    </span>
  );
}
// Kompres foto di browser: crop tengah persegi, maks 256x256 JPEG,
// kualitas diturunkan sampai data URL di bawah ~60KB (disimpan di user_metadata).
async function compressAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak bisa dibaca.'));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (side === 0) throw new Error('File gambar tidak bisa dibaca.');
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    for (const size of [256, 192, 160]) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung pengolahan gambar.');
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      for (const q of [0.85, 0.75, 0.65, 0.55]) {
        const dataUrl = canvas.toDataURL('image/jpeg', q);
        if (dataUrl.length * 0.75 < 60_000) return dataUrl;
      }
    }
    throw new Error('Foto terlalu besar setelah dikompres, coba foto lain.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [view, setView] = useState<View>('beranda');
  const [docs, setDocs] = useState<DocumentWithStatus[]>([]);
  const [ships, setShips] = useState<Ship[]>([]);
  const [totalDocs, setTotalDocs] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<DocumentWithStatus | null>(null);
  const [shipFilter, setShipFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [readAlerts, setReadAlerts] = useState<Set<string>>(new Set());
  const [justRead, setJustRead] = useState<Set<string>>(new Set());
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setReadAlerts(loadReadAlerts()); }, []);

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
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
      if (data.session) {
        supabase.auth.getUser().then(({ data: u }) => {
          if (u.user) setUser(u.user);
        }).catch(() => { /* pakai user dari sesi */ });
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser((prev) => (s ? (prev && prev.id === s.user.id ? prev : s.user) : null));
      setAuthLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      // Ambil SEMUA dokumen per halaman 500 (batas per request di API),
      // terus sampai habis, jadi tidak ada batas total dokumen.
      const fetchAllDocuments = async (): Promise<{
        data: DocumentRow[]; total: number;
      }> => {
        const pageSize = 500;
        const all: DocumentRow[] = [];
        let total = 0;
        for (let offset = 0; ; offset += pageSize) {
          const page = await apiJson<{ data: DocumentRow[]; total: number }>(
            `/api/documents?limit=${pageSize}&offset=${offset}`,
          );
          total = page.total;
          all.push(...page.data);
          if (page.data.length < pageSize || all.length >= total) break;
        }
        return { data: all, total };
      };
      const [docsRes, shipsRes] = await Promise.all([
        fetchAllDocuments(),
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

  const alerts = useMemo(() => buildAlerts(docs), [docs]);
  const crewAlertCount = useMemo(
    () => groupCrew(docs).filter((g) => g.alertCount > 0).length,
    [docs],
  );
  const unreadAlerts = useMemo(
    () => alerts.filter((d) => !readAlerts.has(alertKey(d))),
    [alerts, readAlerts],
  );
  const unreadCount = unreadAlerts.length;

  function openNotifications() {
    setJustRead(new Set(unreadAlerts.map(alertKey)));
    setNotifOpen(true);
    if (unreadAlerts.length > 0) {
      const next = new Set(readAlerts);
      unreadAlerts.forEach((d) => next.add(alertKey(d)));
      setReadAlerts(next);
      try {
        window.localStorage.setItem(READ_ALERTS_KEY, JSON.stringify(Array.from(next)));
      } catch { /* penyimpanan penuh/diblokir: badge tetap hilang sesi ini */ }
    }
  }

  useEffect(() => {
    if (!notifOpen) return;
    function onDocClick(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setNotifOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [notifOpen]);

  if (authLoading) {
    return <main className="loading-screen">Memuat ARKIV…</main>;
  }
  if (!session) {
    return <LoginView configError={authError} />;
  }

  async function handleLogout() {
    await getBrowserSupabase().auth.signOut();
    setDocs([]);
    setShips([]);
    setSelectedDoc(null);
    setView('beranda');
  }

  function goAlerts() {
    setStatusFilter('ALERT');
    setView('dokumen');
  }

  const navItems: { view: View; label: string; icon: string }[] = [
    { view: 'beranda', label: 'Beranda', icon: ICONS.home },
    { view: 'dokumen', label: 'Dokumen', icon: ICONS.doc },
    { view: 'kru', label: 'Kru', icon: ICONS.users },
    { view: 'kapal', label: 'Kapal', icon: ICONS.ship },
    { view: 'kalender', label: 'Kalender', icon: ICONS.calendar },
    { view: 'laporan', label: 'Laporan', icon: ICONS.report },
  ];

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-in">
          <div className="logo">
            <span className="logo-mark"><AnchorIco /></span>ARKIV
          </div>
          <nav className="topnav" aria-label="Utama">
            {navItems.map((item) => (
              <button key={item.view} type="button"
                className={view === item.view ? 'active' : ''}
                onClick={() => setView(item.view)}>
                {item.label}
                {item.view === 'kru' && crewAlertCount > 0 && (
                  <span className="nav-badge"
                    aria-label={`${crewAlertCount} kru punya dokumen alert`}>
                    {crewAlertCount}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="top-actions">
            <button type="button" className="btn-upload-top" onClick={() => setView('upload')}>
              <Ico d={ICONS.upload} size={18} /> Upload Excel
            </button>
            <div className="bell-wrap" ref={bellRef}>
              <button type="button" className="alert-bell"
                onClick={() => (notifOpen ? setNotifOpen(false) : openNotifications())}
                aria-haspopup="dialog" aria-expanded={notifOpen}
                aria-label={unreadCount > 0
                  ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}>
                <Ico d={ICONS.bell} />
                {unreadCount > 0 && <span className="bell-badge">{unreadCount}</span>}
              </button>
              {notifOpen && (
                <div className="notif-pop" role="dialog" aria-label="Notifikasi">
                  <div className="notif-head">
                    <h3>Notifikasi</h3>
                    <button type="button" className="notif-close" aria-label="Tutup notifikasi"
                      onClick={() => setNotifOpen(false)}>
                      <Ico d={ICONS.x} size={18} />
                    </button>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="notif-empty">Tidak ada notifikasi.</p>
                  ) : (
                    <div className="notif-list">
                      {alerts.map((doc) => {
                        const level = alertLevel(doc) ?? 'warning';
                        const ds = daysShort(doc.days_left);
                        const fresh = justRead.has(alertKey(doc));
                        return (
                          <button key={doc.id} type="button"
                            className={`notif-row${fresh ? ' fresh' : ''}`}
                            onClick={() => { setNotifOpen(false); setSelectedDoc(doc); }}>
                            <span className={`alert-ico ${level}`}><Ico d={ICONS.alert} size={18} /></span>
                            <span className="notif-main">
                              <b>{doc.jenis} — {doc.crew?.name ?? 'Tanpa nama'}</b>
                              <span>
                                {doc.crew?.ships?.name ?? 'Tanpa kapal'} ·{' '}
                                {doc.days_left < 0
                                  ? `lewat ${Math.abs(doc.days_left)} hari`
                                  : doc.days_left === 0 ? 'habis hari ini'
                                  : `${doc.days_left} hari lagi`}
                                {' '}· habis {formatDate(doc.berlaku)}
                              </span>
                            </span>
                            {fresh && <span className="notif-dot" aria-label="Baru" />}
                            <span className="notif-days num">{ds.big}<small>{ds.small}</small></span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {alerts.length > 0 && (
                    <button type="button" className="notif-all"
                      onClick={() => { setNotifOpen(false); goAlerts(); }}>
                      Lihat semua dokumen akan kadaluwarsa
                    </button>
                  )}
                </div>
              )}
            </div>
            <button type="button" className="top-avatar" aria-label="Profile"
              onClick={() => setView('profil')}>
              <Avatar user={user} size={38} className="nav-avatar" />
            </button>
          </div>
        </div>
      </header>

      <main className="wrap">
        {loadError ? (
          <div style={{ paddingTop: 28 }}>
            <div className="panel" role="alert">
              <h3>Gagal memuat data</h3>
              <p className="panel-sub" style={{ margin: '8px 0 16px' }}>{loadError}</p>
              <button type="button" className="btn-safety" onClick={loadAll}>Coba lagi</button>
            </div>
          </div>
        ) : (
          <>
            {view === 'beranda' && (
              <BerandaView
                displayName={displayNameOf(user)}
                docs={docs} ships={ships} totalDocs={totalDocs} loading={loading}
                alerts={alerts} onSelect={setSelectedDoc}
                onUpload={() => setView('upload')} onSeeAlerts={goAlerts}
                onShip={(id) => { setShipFilter(id); setView('dokumen'); }}
                onNavigate={setView}
              />
            )}
            {view === 'kru' && (
              <KruView docs={docs} ships={ships} totalDocs={totalDocs}
                loading={loading} onSelect={setSelectedDoc} />
            )}
            {view === 'kalender' && (
              <KalenderView docs={docs} totalDocs={totalDocs}
                loading={loading} onSelect={setSelectedDoc} />
            )}
            {view === 'laporan' && (
              <LaporanView docs={docs} ships={ships} totalDocs={totalDocs}
                loading={loading} />
            )}
            {view === 'dokumen' && (
              <DokumenView
                docs={docs} ships={ships} totalDocs={totalDocs} loading={loading}
                onSelect={setSelectedDoc}
                shipFilter={shipFilter} setShipFilter={setShipFilter}
                statusFilter={statusFilter} setStatusFilter={setStatusFilter}
              />
            )}
            {view === 'upload' && (
              <UploadView onDone={() => { loadAll(); setView('beranda'); }} />
            )}
            {view === 'profil' && (
              <ProfileView user={user ?? session.user} onUserChange={setUser}
                onLogout={handleLogout} />
            )}
            {view === 'kapal' && (
              <KapalView ships={ships} docs={docs} onDone={loadAll}
                onShip={(id) => { setShipFilter(id); setView('dokumen'); }} />
            )}
          </>
        )}
      </main>

      <nav className="bottomnav" aria-label="Utama">
        <button type="button" className={view === 'beranda' ? 'active' : ''}
          onClick={() => setView('beranda')}>
          <Ico d={ICONS.home} />Beranda
        </button>
        <button type="button" className={view === 'dokumen' ? 'active' : ''}
          onClick={() => setView('dokumen')}>
          <Ico d={ICONS.doc} />Dokumen
        </button>
        <button type="button" className={view === 'upload' ? 'active' : ''}
          onClick={() => setView('upload')} aria-label="Upload Excel">
          <span className="fab"><Ico d={ICONS.plus} size={26} /></span>Upload
        </button>
        <button type="button" className={view === 'kapal' ? 'active' : ''}
          onClick={() => setView('kapal')}>
          <Ico d={ICONS.ship} />Kapal
        </button>
        <button type="button" className={view === 'kru' ? 'active' : ''}
          onClick={() => setView('kru')}>
          <Ico d={ICONS.users} />Kru
          {crewAlertCount > 0 && (
            <span className="bn-badge"
              aria-label={`${crewAlertCount} kru punya dokumen alert`}>
              {crewAlertCount}
            </span>
          )}
        </button>
      </nav>

      {selectedDoc && (
        <DocSheet
          doc={selectedDoc}
          onClose={() => setSelectedDoc(null)}
          onDelete={() => { loadAll(); setSelectedDoc(null); }}
        />
      )}
    </>
  );
}

// ─── PROFILE ──────────────────────────────────────────────────────────────────
function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function ProfileView({ user, onUserChange, onLogout }: {
  user: User; onUserChange: (u: User) => void; onLogout: () => void;
}) {
  const displayName = displayNameOf(user);
  const avatar = avatarOf(user);
  const [name, setName] = useState(displayName === 'Admin' ? '' : displayName);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [nameBusy, setNameBusy] = useState(false);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoMsg, setPhotoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [againPw, setAgainPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    setName(displayName === 'Admin' ? '' : displayName);
  }, [displayName]);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameMsg({ ok: false, text: 'Nama tidak boleh kosong.' });
      return;
    }
    setNameBusy(true); setNameMsg(null);
    try {
      const { data, error } = await getBrowserSupabase().auth.updateUser({
        data: { display_name: trimmed, full_name: trimmed },
      });
      if (error) throw error;
      if (data.user) onUserChange(data.user);
      setNameMsg({ ok: true, text: 'Nama berhasil diubah.' });
    } catch (err) {
      setNameMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengubah nama.' });
    } finally { setNameBusy(false); }
  }

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoMsg(null);
    if (!file.type.startsWith('image/')) {
      setPhotoMsg({ ok: false, text: 'File yang dipilih bukan gambar.' });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setPhotoMsg({ ok: false, text: 'Foto terlalu besar, maksimal 8 MB.' });
      return;
    }
    setPhotoBusy(true);
    try {
      const dataUrl = await compressAvatar(file);
      setPhotoPreview(dataUrl);
      const { data, error } = await getBrowserSupabase().auth.updateUser({
        data: { avatar_url: dataUrl },
      });
      if (error) throw error;
      if (data.user) onUserChange(data.user);
      setPhotoMsg({ ok: true, text: 'Foto profil berhasil diubah.' });
    } catch (err) {
      setPhotoPreview('');
      setPhotoMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengubah foto.' });
    } finally { setPhotoBusy(false); }
  }

  async function removePhoto() {
    setPhotoBusy(true); setPhotoMsg(null);
    try {
      const { data, error } = await getBrowserSupabase().auth.updateUser({
        data: { avatar_url: null },
      });
      if (error) throw error;
      if (data.user) onUserChange(data.user);
      setPhotoPreview('');
      setPhotoMsg({ ok: true, text: 'Foto profil dihapus.' });
    } catch (err) {
      setPhotoMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal menghapus foto.' });
    } finally { setPhotoBusy(false); }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPw.length < 8) {
      setPwMsg({ ok: false, text: 'Password baru minimal 8 karakter.' });
      return;
    }
    if (newPw !== againPw) {
      setPwMsg({ ok: false, text: 'Ulangan password baru tidak sama.' });
      return;
    }
    if (newPw === curPw) {
      setPwMsg({ ok: false, text: 'Password baru tidak boleh sama dengan password saat ini.' });
      return;
    }
    if (!user.email) {
      setPwMsg({ ok: false, text: 'Email user tidak ditemukan, tidak bisa verifikasi password.' });
      return;
    }
    setPwBusy(true);
    try {
      const supabase = getBrowserSupabase();
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email, password: curPw,
      });
      if (verifyError) {
        setPwMsg({ ok: false, text: 'Password saat ini salah.' });
        return;
      }
      const { data, error } = await supabase.auth.updateUser({ password: newPw });
      if (error) throw error;
      if (data.user) onUserChange(data.user);
      setCurPw(''); setNewPw(''); setAgainPw('');
      setPwMsg({ ok: true, text: 'Password berhasil diubah. Pakai password baru saat login berikutnya.' });
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengubah password.' });
    } finally { setPwBusy(false); }
  }

  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: 'Nama', value: displayName },
    { label: 'Email', value: user.email ?? '—' },
    { label: 'Peran', value: 'Admin' },
    { label: 'ID user', value: user.id, mono: true },
    { label: 'Akun dibuat', value: formatDateTime(user.created_at) },
    { label: 'Terakhir login', value: formatDateTime(user.last_sign_in_at) },
  ];
  const shownAvatar = photoPreview || avatar;
  return (
    <>
      <div className="greet">
        <div>
          <h1>Profile</h1>
        </div>
      </div>
      <section className="panel profile-card" aria-label="Informasi user">
        <div className="profile-head">
          {shownAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="profile-avatar avatar-img" src={shownAvatar} alt="Foto profil" />
          ) : (
            <span className="profile-avatar"><Ico d={ICONS.user} size={28} /></span>
          )}
          <span>
            <h3>{displayName}</h3>
            <p>{user.email ?? ''}</p>
          </span>
        </div>
        <dl className="profile-rows">
          {rows.map((r) => (
            <div key={r.label} className="profile-row">
              <dt>{r.label}</dt>
              <dd className={r.mono ? 'mono' : undefined}>{r.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel profile-card" aria-label="Ubah nama dan foto">
        <h3>Nama dan foto</h3>
        <form onSubmit={saveName} style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="profile-name">Nama tampilan</label>
            <input id="profile-name" className="form-input" type="text" maxLength={60}
              autoComplete="name" placeholder="Nama" value={name}
              onChange={(e) => setName(e.target.value)} />
          </div>
          {nameMsg && (
            <p className={nameMsg.ok ? 'info-banner' : 'error-banner'} role="status">{nameMsg.text}</p>
          )}
          <button type="submit" className="btn-safety" disabled={nameBusy}>
            {nameBusy ? 'Menyimpan…' : 'Simpan nama'}
          </button>
        </form>
        <div className="profile-photo-actions">
          <input ref={fileRef} type="file" accept="image/*" hidden
            aria-label="Pilih foto profil" onChange={pickPhoto} />
          <button type="button" className="btn-ghost" disabled={photoBusy}
            onClick={() => fileRef.current?.click()}>
            {photoBusy ? 'Memproses foto…' : avatar ? 'Ganti foto' : 'Pilih foto'}
          </button>
          {avatar && (
            <button type="button" className="btn-ghost" disabled={photoBusy}
              onClick={removePhoto}>
              Hapus foto
            </button>
          )}
        </div>
        {photoMsg && (
          <p className={photoMsg.ok ? 'info-banner' : 'error-banner'} role="status"
            style={{ marginTop: 14 }}>{photoMsg.text}</p>
        )}
      </section>

      <section className="panel profile-card" aria-label="Ubah password">
        <h3>Ubah password</h3>
        <form onSubmit={savePassword} style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="pw-current">Password saat ini</label>
            <input id="pw-current" className="form-input" type="password" required
              autoComplete="current-password" value={curPw}
              onChange={(e) => setCurPw(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="pw-new">Password baru</label>
            <input id="pw-new" className="form-input" type="password" required
              autoComplete="new-password" value={newPw}
              onChange={(e) => setNewPw(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="pw-again">Ulangi password baru</label>
            <input id="pw-again" className="form-input" type="password" required
              autoComplete="new-password" value={againPw}
              onChange={(e) => setAgainPw(e.target.value)} />
          </div>
          {pwMsg && (
            <p className={pwMsg.ok ? 'info-banner' : 'error-banner'} role="status">{pwMsg.text}</p>
          )}
          <button type="submit" className="btn-safety" disabled={pwBusy}>
            {pwBusy ? 'Menyimpan…' : 'Ubah password'}
          </button>
        </form>
      </section>

      <section className="panel profile-card" aria-label="Keluar">
        <button type="button" className="btn-logout-profile" onClick={onLogout}>
          <Ico d={ICONS.logout} size={19} /> Keluar
        </button>
      </section>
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
    <main className="login">
      <div className="login-in">
        <div className="logo">
          <span className="logo-mark"><AnchorIco size={22} /></span>ARKIV
        </div>
        <form onSubmit={handleLogin}>
          <div>
            <label htmlFor="login-email">Email</label>
            <input id="login-email" type="email" required autoComplete="username"
              placeholder="Email" value={email}
              onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="login-password">Password</label>
            <input id="login-password" type="password" required
              autoComplete="current-password" placeholder="Password"
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" className="btn-login" disabled={loading}>
            {loading ? 'Memproses…' : 'Masuk'}
          </button>
        </form>
      </div>
    </main>
  );
}

// ─── BERANDA ──────────────────────────────────────────────────────────────────
function BerandaView({ displayName, docs, ships, totalDocs, loading, alerts, onSelect, onUpload, onSeeAlerts, onShip, onNavigate }: {
  displayName: string;
  docs: DocumentWithStatus[]; ships: Ship[]; totalDocs: number; loading: boolean;
  alerts: DocumentWithStatus[];
  onSelect: (d: DocumentWithStatus) => void;
  onUpload: () => void; onSeeAlerts: () => void; onShip: (id: string) => void;
  onNavigate: (v: View) => void;
}) {
  const summary = summarizeAlerts(docs);
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang'
    : hour < 19 ? 'Selamat sore' : 'Selamat malam';
  const monthName = now.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
  const urgent = alerts[0];
  const healthyPct = docs.length === 0 ? 100
    : Math.round(((docs.length - alerts.length) / docs.length) * 100);

  // Strip kalender: dokumen habis per bulan, 6 bulan ke depan.
  const calMonths = useMemo(() => {
    const out: { label: string; year: string; count: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const count = docs.filter((doc) => {
        if (doc.days_left < 0) return false;
        const [y, m] = doc.berlaku.split('-').map(Number);
        return y === d.getFullYear() && m === d.getMonth() + 1;
      }).length;
      out.push({
        label: d.toLocaleDateString('id-ID', { month: 'short' }),
        year: String(d.getFullYear()), count,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);
  const calMax = Math.max(1, ...calMonths.map((m) => m.count));

  return (
    <>
      <div className="greet">
        <div>
          <h1>{greeting}, {displayName}</h1>
          <p>
            {loading ? 'Memuat dokumen…'
              : docs.length === 0 ? 'Belum ada dokumen. Upload master data Excel untuk mulai memantau.'
              : summary.total === 0 ? 'Semua dokumen aman, tidak ada yang masuk jendela peringatan.'
              : `${summary.expired} dokumen sudah lewat, ${summary.critical} kritis dalam 30 hari` +
                (summary.passportSoon > 0
                  ? `, ${summary.passportSoon} paspor masuk peringatan 6 bulan.` : '.')}
          </p>
        </div>
        <div className="date-chip" aria-hidden="true">
          <b>{now.getDate()}</b><span>{monthName}</span>
        </div>
      </div>

      <div className="bento">
        <section className="hero" aria-label="Perlu tindakan">
          {loading ? (
            <>
              <span className="kicker calm">Memuat</span>
              <h2>Memeriksa masa berlaku…</h2>
            </>
          ) : urgent ? (
            <>
              <span className="kicker"><Ico d={ICONS.alert} size={15} /> Perlu tindakan</span>
              <h2>{summary.total} dokumen tidak bisa menunggu</h2>
              <p className="sub">
                Yang paling mendesak tampil di sini. Ketuk untuk lihat detail
                dan urus perpanjangannya.
              </p>
              <button type="button" className="hero-doc" onClick={() => onSelect(urgent)}>
                <span className={`hero-days${urgent.days_left >= 0 ? ' soonish' : ''}`}>
                  <b>{daysShort(urgent.days_left).big}</b>
                  <span>{daysShort(urgent.days_left).small}</span>
                </span>
                <span>
                  <h3>{urgent.jenis} {urgent.crew?.name ?? ''}</h3>
                  <p>
                    {urgent.crew?.jabatan ? `${urgent.crew.jabatan}, ` : ''}
                    {urgent.crew?.ships?.name ?? 'Tanpa kapal'} — habis {formatDate(urgent.berlaku)}
                  </p>
                </span>
                <span className="chev"><Ico d={ICONS.chev} /></span>
              </button>
              {alerts.length > 1 && (
                <div className="hero-next">
                  {alerts.slice(1, 4).map((d) => (
                    <button key={d.id} type="button" onClick={() => onSelect(d)}>
                      {d.jenis} {d.crew?.name?.split(' ')[0] ?? ''}{' '}
                      <b>{d.days_left < 0
                        ? `${Math.abs(d.days_left)} hari lewat`
                        : `${d.days_left} hari lagi`}</b>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : docs.length === 0 ? (
            <>
              <span className="kicker calm">Mulai di sini</span>
              <h2>Upload master data Excel kru</h2>
              <p className="sub">
                Sistem membaca nama kolom, memeriksa tanggal, data kosong, dan
                duplikasi, lalu menampilkan preview sebelum data disimpan.
              </p>
              <button type="button" className="hero-cta" onClick={onUpload}>
                <Ico d={ICONS.upload} size={18} /> Upload Excel
              </button>
            </>
          ) : (
            <>
              <span className="kicker calm"><Ico d={ICONS.shield} size={15} /> Semua aman</span>
              <h2>Tidak ada dokumen yang perlu diurus</h2>
              <p className="sub">Saat ini tidak ada yang masuk jendela peringatan.</p>
            </>
          )}
        </section>

        <div className="tile tile-stat">
          <span className="lbl"><Ico d={ICONS.doc} size={16} /> Dokumen terpantau</span>
          <span className="big num">{totalDocs}</span>
          <span className="note">
            {docs.length - alerts.length} di luar jendela peringatan
            {totalDocs > docs.length ? ` dari ${docs.length} terdekat kadaluwarsa` : ''}
          </span>
        </div>
        <button type="button" className="tile tile-upload" onClick={onUpload}>
          <Ico d={ICONS.upload} size={26} />
          <span>
            <span className="big">Upload Excel kru</span>
            <span className="note" style={{ display: 'block' }}>
              Preview dan pemeriksaan dulu, baru simpan
            </span>
          </span>
        </button>

        <section className="tile cal" aria-label="Kepadatan masa berlaku">
          <h3>Kepadatan masa berlaku</h3>
          <p className="cal-sub">
            Jumlah dokumen yang habis per bulan, 6 bulan ke depan.
            Bulan padat berarti jadwal perpanjangan menumpuk.
          </p>
          <div className="cal-grid">
            {calMonths.map((m) => (
              <div key={`${m.label}-${m.year}`} className="cal-col">
                <span className="cal-count num">{m.count}</span>
                <div
                  className={`cal-bar${m.count >= calMax && m.count > 2 ? ' hot' : m.count > 1 ? ' mid' : ''}`}
                  style={{ height: 18 + (m.count / calMax) * 74 }}
                />
                <span className="cal-mon">{m.label}<span>{m.year}</span></span>
              </div>
            ))}
          </div>
        </section>
        <div className="tile tile-stat tile-health">
          <span className="lbl"><Ico d={ICONS.shield} size={16} /> Kesehatan armada</span>
          <span className="big num">{healthyPct}%</span>
          <span className="note">Dokumen di luar jendela peringatan dari yang terpantau</span>
        </div>
        <button type="button" className="tile tile-shortcut"
          onClick={() => onNavigate('kalender')}>
          <span className="shortcut-ico"><Ico d={ICONS.calendar} size={24} /></span>
          <span>
            <span className="big">Kalender</span>
            <span className="note">Tanggal habis dokumen per hari</span>
          </span>
          <span className="chev"><Ico d={ICONS.chev} size={20} /></span>
        </button>
        <button type="button" className="tile tile-shortcut"
          onClick={() => onNavigate('laporan')}>
          <span className="shortcut-ico"><Ico d={ICONS.report} size={24} /></span>
          <span>
            <span className="big">Laporan</span>
            <span className="note">Rekap kadaluwarsa, unduh Excel / cetak</span>
          </span>
          <span className="chev"><Ico d={ICONS.chev} size={20} /></span>
        </button>
      </div>

      <AlertCenter
        alerts={alerts} docsLoaded={docs.length} totalDocs={totalDocs}
        loading={loading} onSelect={onSelect} onSeeAll={onSeeAlerts}
      />

      <div className="sec-head">
        <div>
          <h2>Kapal</h2>
          <p>Ketuk kapal untuk menyaring dokumennya</p>
        </div>
      </div>
      {ships.length === 0 ? (
        <div className="empty">
          <h3>Belum ada kapal</h3>
          <p>Kapal dibuat otomatis saat impor Excel, atau tambah manual di menu Kapal.</p>
        </div>
      ) : (
        <div className="ships">
          {ships.map((ship) => {
            const shipDocs = docs.filter((d) => d.crew?.ship_id === ship.id);
            const shipAlerts = shipDocs.filter(isAlert);
            const pct = shipDocs.length === 0 ? 100
              : Math.round(((shipDocs.length - shipAlerts.length) / shipDocs.length) * 100);
            const expiredCount = shipDocs.filter((d) => d.days_left < 0).length;
            return (
              <button key={ship.id} type="button" className="ship" onClick={() => onShip(ship.id)}>
                <span className="ship-top">
                  <span>
                    <h3>{ship.name}</h3>
                    <span className="type">{ship.type ?? 'Kapal'}{ship.flag ? `, ${ship.flag}` : ''}</span>
                  </span>
                  <Ring pct={pct} color={pct >= 80 ? 'var(--ok)' : pct >= 50 ? 'var(--warn)' : 'var(--expired)'}>
                    <span className="pct num">{pct}%</span>
                  </Ring>
                </span>
                <span className="ship-meta">
                  <span><b className="num">{shipDocs.length}</b> dokumen</span>
                  <span><b className="num">{shipAlerts.length}</b> alert</span>
                </span>
                <span className={`ship-alert${expiredCount > 0 ? ' bad' : shipAlerts.length > 0 ? ' warnbg' : ' good'}`}>
                  <Ico d={expiredCount > 0 || shipAlerts.length > 0 ? ICONS.alert : ICONS.shield} size={16} />
                  {shipDocs.length === 0 ? 'Belum ada dokumen'
                    : expiredCount > 0 ? `${expiredCount} dokumen sudah lewat`
                    : shipAlerts.length > 0 ? `${shipAlerts.length} masuk jendela peringatan`
                    : 'Semua dokumen aman'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

// ─── ALERT CENTER ─────────────────────────────────────────────────────────────
function AlertCenter({ alerts, docsLoaded, totalDocs, loading, onSelect, onSeeAll }: {
  alerts: DocumentWithStatus[]; docsLoaded: number; totalDocs: number; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void; onSeeAll: () => void;
}) {
  const [notifState, setNotifState] = useState<string>('');

  async function enableNotifications() {
    if (!('Notification' in window)) {
      setNotifState('Browser ini tidak mendukung notifikasi.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setNotifState('Izin notifikasi tidak diberikan. Alert tetap tampil di halaman ini.');
      return;
    }
    setNotifState('Notifikasi browser aktif untuk alert kedaluwarsa.');
    if (alerts.length > 0) {
      const top = alerts[0];
      new Notification(`ARKIV: ${alerts.length} dokumen perlu perhatian`, {
        body: `${top.jenis} ${top.crew?.name ?? ''} — ${alertReason(top)}`,
      });
    }
  }

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Alert kedaluwarsa</h2>
          <p>Dokumen yang sudah lewat atau akan habis.</p>
        </div>
        {alerts.length > 10 && (
          <button type="button" className="clear-filter" onClick={onSeeAll}>
            Lihat semua {alerts.length} alert
          </button>
        )}
      </div>
      {loading ? (
        <div className="empty"><h3>Memuat alert…</h3></div>
      ) : alerts.length === 0 ? (
        <div className="empty">
          <h3>Tidak ada alert</h3>
          <p>Tidak ada dokumen yang sudah lewat atau masuk jendela peringatan.</p>
        </div>
      ) : (
        <div className="alert-panel">
          {alerts.slice(0, 10).map((doc) => {
            const level = alertLevel(doc) ?? 'warning';
            const ds = daysShort(doc.days_left);
            return (
              <button key={doc.id} type="button" className="alert-row" onClick={() => onSelect(doc)}>
                <span className={`alert-ico ${level}`}><Ico d={ICONS.alert} size={20} /></span>
                <span className="alert-main">
                  <h3>{doc.jenis} — {doc.crew?.name ?? 'Tanpa nama'}</h3>
                  <p>
                    {doc.crew?.ships?.name ?? 'Tanpa kapal'} · {alertReason(doc)} ·
                    habis {formatDate(doc.berlaku)}
                  </p>
                </span>
                <span className="alert-side">
                  <b className="num">{ds.big}</b><span>{ds.small}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {totalDocs > docsLoaded && (
        <p className="alert-note" role="status">
          Alert dihitung dari {docsLoaded} dokumen terdekat kadaluwarsa
          dari total {totalDocs} dokumen.
        </p>
      )}
      <div>
        <button type="button" className="btn-notif" onClick={enableNotifications}>
          <Ico d={ICONS.bell} size={17} /> Aktifkan notifikasi browser
        </button>
        {notifState && <p className="alert-note" role="status">{notifState}</p>}
      </div>
    </>
  );
}

// ─── KARTU SERTIFIKAT (arah B di dalam struktur C) ───────────────────────────
const STAMP_LABEL: Record<AlertStatus, string> = {
  EXPIRED: 'LEWAT', CRITICAL: 'KRITIS', WARN: 'PERHATIAN', SOON: 'SEGERA', OK: 'AMAN',
};

function DocRow({ doc, onClick }: { doc: DocumentWithStatus; onClick: () => void }) {
  const st = doc.status.toLowerCase();
  const daysText = doc.days_left < 0
    ? `lewat ${Math.abs(doc.days_left)} hari`
    : doc.days_left === 0 ? 'habis hari ini'
    : `${doc.days_left} hari lagi`;
  return (
    <button type="button" className="cert" onClick={onClick}
      aria-label={`${doc.jenis} ${doc.crew?.name ?? ''}, ${STAMP_LABEL[doc.status]}, ${daysText}`}>
      <span className="serial">
        <span>NO. SERI {doc.nomor ?? '—'}</span>
        <span className="issuer">{(doc.penerbit ?? '').toUpperCase()}</span>
      </span>
      <span className={`stamp ${st}`} aria-hidden="true">{STAMP_LABEL[doc.status]}</span>
      <span className="jenis" style={{ display: 'block' }}>{doc.jenis}</span>
      <span className="nama" style={{ display: 'block' }}>{doc.crew?.name ?? 'Tanpa nama'}</span>
      <span className="jabatan" style={{ display: 'block' }}>
        {doc.crew?.jabatan ?? 'Kru'}
        {doc.crew?.ships?.name ? ` · ${doc.crew.ships.name}` : ''}
        {isPassport(doc.jenis) ? ' · peringatan 6 bulan' : ''}
      </span>
      <span className="valid">
        <span>
          <span className="cap" style={{ display: 'block' }}>Berlaku sampai</span>
          <span className="date">{formatDate(doc.berlaku)}</span>
        </span>
        <span className={`days ${st}`}>{daysText}</span>
      </span>
    </button>
  );
}

// ─── DOKUMEN ──────────────────────────────────────────────────────────────────
const PAGE_SIZE = 20;

function DokumenView({ docs, ships, totalDocs, loading, onSelect, shipFilter, setShipFilter, statusFilter, setStatusFilter }: {
  docs: DocumentWithStatus[]; ships: Ship[]; totalDocs: number; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
  shipFilter: string; setShipFilter: (v: string) => void;
  statusFilter: StatusFilter; setStatusFilter: (v: StatusFilter) => void;
}) {
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(0);
  const types = useMemo(
    () => Array.from(new Set(docs.map((d) => d.jenis))).sort(),
    [docs],
  );
  const alertCount = useMemo(() => docs.filter(isAlert).length, [docs]);

  const filtered = useMemo(() => docs.filter((d) => {
    const needle = q.trim().toLowerCase();
    const matchQ = !needle
      || (d.crew?.name ?? '').toLowerCase().includes(needle)
      || (d.nomor ?? '').toLowerCase().includes(needle)
      || d.jenis.toLowerCase().includes(needle)
      || (d.crew?.ships?.name ?? '').toLowerCase().includes(needle);
    const matchS = !statusFilter
      || (statusFilter === 'ALERT' ? isAlert(d) : d.status === statusFilter);
    const matchT = !typeFilter || d.jenis === typeFilter;
    const matchShip = !shipFilter || d.crew?.ship_id === shipFilter;
    return matchQ && matchS && matchT && matchShip;
  }), [docs, q, statusFilter, typeFilter, shipFilter]);

  useEffect(() => { setPage(0); }, [q, statusFilter, typeFilter, shipFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageDocs = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div className="greet">
        <div>
          <h1>Dokumen</h1>
          <p>
            {filtered.length} dari {docs.length} dokumen terpantau
            {totalDocs > docs.length
              ? ` (${docs.length} terdekat kadaluwarsa dari total ${totalDocs})` : ''}.
          </p>
        </div>
      </div>

      <div className="searchbar">
        <label className="search">
          <Ico d={ICONS.search} size={19} />
          <span className="visually-hidden">Cari dokumen</span>
          <input placeholder="Nama kru, nomor, jenis, kapal…" value={q}
            onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          <span className="visually-hidden">Filter kapal</span>
          <select className="select-ctl" value={shipFilter}
            onChange={(e) => setShipFilter(e.target.value)}>
            <option value="">Semua kapal</option>
            {ships.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>
          <span className="visually-hidden">Filter jenis dokumen</span>
          <select className="select-ctl" value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">Semua jenis</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>

      <div className="chips" role="group" aria-label="Filter status">
        <button type="button" className={`chip${!statusFilter ? ' active' : ''}`}
          onClick={() => setStatusFilter('')}>
          Semua <span className="n num">{docs.length}</span>
        </button>
        <button type="button" className={`chip${statusFilter === 'ALERT' ? ' active' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'ALERT' ? '' : 'ALERT')}>
          <span className="dot" style={{ background: 'var(--expired)' }} />
          Akan kadaluwarsa <span className="n num">{alertCount}</span>
        </button>
        {(Object.keys(STATUS_LABEL) as AlertStatus[]).map((s) => (
          <button key={s} type="button"
            className={`chip${statusFilter === s ? ' active' : ''}`}
            onClick={() => setStatusFilter(statusFilter === s ? '' : s)}>
            <span className="dot" style={{ background: STATUS_COLOR[s] }} />
            {STATUS_LABEL[s]}{' '}
            <span className="n num">{docs.filter((d) => d.status === s).length}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="doc-list" aria-label="Memuat dokumen">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="doc"><div className="skeleton" style={{ flex: 1, height: 44 }} /></div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty">
          <h3>{docs.length === 0 ? 'Belum ada dokumen' : 'Tidak ada yang cocok'}</h3>
          <p>
            {docs.length === 0
              ? 'Upload master data Excel untuk mulai memantau masa berlaku.'
              : 'Coba longgarkan pencarian atau filternya.'}
          </p>
        </div>
      ) : (
        <>
          <div className="doc-list">
            {pageDocs.map((doc) => (
              <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />
            ))}
          </div>
          {pageCount > 1 && (
            <div className="pager">
              <button type="button" disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Sebelumnya
              </button>
              <span>Halaman {page + 1} dari {pageCount}</span>
              <button type="button" disabled={page >= pageCount - 1}
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}>
                Berikutnya
              </button>
            </div>
          )}
        </>
      )}
    </>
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

const ISSUE_TAG: Record<string, { label: string; cls: string }> = {
  invalid_date: { label: 'Tanggal invalid', cls: 'error' },
  empty_required: { label: 'Data kosong', cls: 'error' },
  duplicate_file: { label: 'Duplikat di file', cls: 'warn' },
  duplicate_db: { label: 'Sudah di database', cls: 'info' },
  missing_name: { label: 'Kolom belum dipetakan', cls: 'error' },
  missing_jenis: { label: 'Kolom belum dipetakan', cls: 'error' },
  missing_date: { label: 'Kolom belum dipetakan', cls: 'error' },
};

type ImportResult = {
  inserted: number;
  skipped: { row: number; reason: string }[];
  warning?: string;
  summary?: UploadPreview['summary'];
};

function UploadView({ onDone }: { onDone: () => void }) {
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [loading, setLoading] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [fileB64, setFileB64] = useState('');
  const suppressRecheck = useRef(false);

  async function requestPreview(f: File, withMapping?: Record<string, string>) {
    const form = new FormData();
    form.append('file', f);
    if (withMapping) form.append('mapping', JSON.stringify(withMapping));
    return apiJson<UploadPreview>('/api/upload', { method: 'POST', body: form });
  }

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
      const data = await requestPreview(f);
      suppressRecheck.current = true;
      setPreview(data);
      setMapping(data.mapping ?? {});
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(
          null, Array.from(bytes.subarray(i, i + chunk)),
        );
      }
      setFileB64(btoa(binary));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membaca file.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }

  // Mapping diubah user -> periksa ulang di server supaya ringkasan,
  // tanda per baris, dan duplikat selalu sesuai pemetaan terbaru.
  useEffect(() => {
    if (!preview || !file) return;
    if (suppressRecheck.current) {
      suppressRecheck.current = false;
      return;
    }
    const timer = setTimeout(async () => {
      setRechecking(true);
      try {
        const data = await requestPreview(file, mapping);
        setPreview(data);
        setError('');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Gagal memeriksa ulang file.');
      } finally {
        setRechecking(false);
      }
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapping]);

  async function handleConfirm() {
    if (mode === 'replace' && !confirm(
      'Mode Ganti Semua: dokumen lama dihapus setelah data baru berhasil disimpan. Lanjutkan?',
    )) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiJson<ImportResult>('/api/confirm', {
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
    <>
      <div className="greet"><div>
        <h1>Hasil impor</h1>
        <p>Baris yang bermasalah dilewati dan dilaporkan, tidak ikut disimpan.</p>
      </div></div>
      <div className="panel">
        <div className="summary-grid">
          <div className="summary-cell good"><b className="num">{result.inserted}</b><span>Berhasil disimpan</span></div>
          <div className="summary-cell warnish"><b className="num">{result.skipped.length}</b><span>Dilewati</span></div>
          {result.summary && (
            <div className="summary-cell"><b className="num">{result.summary.total_rows}</b><span>Total baris di file</span></div>
          )}
        </div>
        {result.warning && <p className="error-banner" role="alert">{result.warning}</p>}
        {result.skipped.length > 0 && (
          <div className="issue-list">
            {result.skipped.slice(0, 20).map((s) => (
              <div key={s.row} className="issue-card">
                <span className="issue-tag warn">Baris {s.row}</span>
                <span className="issue-msg">{s.reason}</span>
              </div>
            ))}
            {result.skipped.length > 20 && (
              <p className="alert-note">…dan {result.skipped.length - 20} baris dilewati lainnya.</p>
            )}
          </div>
        )}
        <div style={{ marginTop: 20 }}>
          <button type="button" className="btn-safety" onClick={onDone}>
            Kembali ke Beranda
          </button>
        </div>
      </div>
    </>
  );

  const mappedRoles = new Set(Object.values(mapping).filter(Boolean));
  const mappingComplete = mappedRoles.has('nama') && mappedRoles.has('jenis') && mappedRoles.has('berlaku');
  const summary = preview?.summary;
  // Tanda baris preview: error (invalid/kosong) lebih berat dari duplikat.
  const rowSeverity = new Map<number, 'bad' | 'warn'>();
  for (const iss of preview?.issues ?? []) {
    if (iss.row < 2) continue;
    if (iss.type === 'invalid_date' || iss.type === 'empty_required') {
      rowSeverity.set(iss.row, 'bad');
    } else if (!rowSeverity.has(iss.row)) {
      rowSeverity.set(iss.row, 'warn');
    }
  }

  return (
    <>
      <div className="greet"><div>
        <h1>Upload master data</h1>
        <p>
          Sistem membaca nama kolom, memeriksa format tanggal, data kosong,
          dan duplikasi di file maupun database. Preview dulu, baru disimpan.
        </p>
      </div></div>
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
          <Ico d={ICONS.upload} size={34} />
          <h3>Seret file Excel ke sini</h3>
          <p>.xlsx, maksimum 5 MB, maksimum 5.000 baris — sheet pertama yang dibaca</p>
          <label className="btn-safety" htmlFor="file-input" style={{ cursor: 'pointer' }}>
            Pilih file
          </label>
          <input
            id="file-input" type="file" accept=".xlsx" className="visually-hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
        </div>
      )}

      {loading && !preview && (
        <div className="empty" style={{ marginTop: 16 }}><h3>Memeriksa file…</h3></div>
      )}

      {preview && (
        <>
          <div className="panel">
            <h3>Hasil pemeriksaan — {file?.name}</h3>
            <p className="panel-sub">
              {rechecking ? 'Memeriksa ulang dengan pemetaan terbaru…'
                : 'Belum ada yang disimpan. Periksa ringkasan dan pemetaan kolom di bawah.'}
            </p>
            {summary && (
              <div className="summary-grid">
                <div className="summary-cell"><b className="num">{summary.total_rows}</b><span>Total baris</span></div>
                <div className="summary-cell good"><b className="num">{summary.valid_rows}</b><span>Valid, siap disimpan</span></div>
                <div className="summary-cell bad"><b className="num">{summary.invalid_date_rows}</b><span>Tanggal tidak valid</span></div>
                <div className="summary-cell bad"><b className="num">{summary.empty_rows}</b><span>Data penting kosong</span></div>
                <div className="summary-cell warnish"><b className="num">{summary.duplicate_file_rows}</b><span>Duplikat di dalam file</span></div>
                <div className="summary-cell warnish"><b className="num">{summary.duplicate_db_rows}</b><span>Sudah ada di database</span></div>
              </div>
            )}
            <p className="alert-note">
              Baris tanggal invalid, data kosong, dan duplikat di file tidak ikut
              disimpan. Duplikat database dilewati pada mode Tambah, digantikan
              pada mode Ganti Semua.
            </p>
          </div>

          <div className="panel">
            <h3>Pemetaan kolom</h3>
            <p className="panel-sub">
              Nama kolom terdeteksi otomatis. Ubah bila perlu — pemeriksaan
              langsung diulang.
            </p>
            <div style={{ marginTop: 8 }}>
              {preview.columns.map((col, i) => (
                <div key={col.name} className="mapping-row">
                  <label className="mapping-col-name" htmlFor={`mapping-${i}`}>
                    {col.name || '(tanpa nama)'}
                    <small>{col.empty_count} sel kosong dari {preview.total_rows} baris</small>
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
            {!mappingComplete && (
              <p className="error-banner" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
                Kolom Nama Crew, Jenis Dokumen, dan Tanggal Berlaku wajib dipetakan
                sebelum bisa disimpan.
              </p>
            )}
          </div>

          {preview.issues.length > 0 && (
            <div className="panel">
              <h3>Isu terdeteksi</h3>
              <div className="issue-list">
                {preview.issues.slice(0, 30).map((iss, i) => {
                  const tag = ISSUE_TAG[iss.type] ?? { label: iss.type, cls: 'warn' };
                  return (
                    <div key={i} className="issue-card">
                      <span className={`issue-tag ${tag.cls}`}>{tag.label}</span>
                      <span className="issue-msg">{iss.message}</span>
                    </div>
                  );
                })}
              </div>
              {(preview.issues.length > 30 || preview.issues_truncated) && (
                <p className="alert-note">
                  Daftar isu dipotong untuk tampilan; hitungan lengkap ada di
                  ringkasan pemeriksaan di atas.
                </p>
              )}
            </div>
          )}

          <div className="panel">
            <h3>Preview 20 baris pertama</h3>
            <p className="panel-sub">Baris merah bermasalah, kuning duplikat.</p>
            <div className="table-scroll" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr><th>Baris</th>{preview.columns.map((c) => <th key={c.name}>{c.name}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.preview_rows.slice(0, 20).map((row, i) => {
                    const sev = rowSeverity.get(i + 2);
                    return (
                      <tr key={i} className={sev === 'bad' ? 'row-bad' : sev === 'warn' ? 'row-warn' : ''}>
                        <td className="num">{i + 2}</td>
                        {preview.columns.map((c) => (
                          <td key={c.name}>{row[c.name] ?? '—'}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <h3>Mode simpan</h3>
            <div className="mode-row" role="group" aria-label="Mode impor">
              <button type="button" className={`mode${mode === 'append' ? ' selected' : ''}`}
                onClick={() => setMode('append')} aria-pressed={mode === 'append'}>
                <b>Tambah</b>
                <span>Data lama tetap. Duplikat database dilewati.</span>
              </button>
              <button type="button" className={`mode${mode === 'replace' ? ' selected' : ''}`}
                onClick={() => setMode('replace')} aria-pressed={mode === 'replace'}>
                <b>Ganti semua</b>
                <span>Data baru disimpan dulu, baru data lama dihapus. Gagal impor, data lama utuh.</span>
              </button>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn-safety" onClick={handleConfirm}
                disabled={loading || rechecking || !mappingComplete}>
                {loading ? 'Menyimpan…' : `Simpan ${summary?.valid_rows ?? 0} baris valid`}
              </button>
              <button type="button" className="btn-ghost"
                onClick={() => { setFile(null); setPreview(null); setError(''); }}>
                Batal
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ─── KRU ──────────────────────────────────────────────────────────────────────
function KruView({ docs, ships, totalDocs, loading, onSelect }: {
  docs: DocumentWithStatus[]; ships: Ship[]; totalDocs: number; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
}) {
  const [q, setQ] = useState('');
  const [shipId, setShipId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const groups = useMemo(() => groupCrew(docs), [docs]);
  const filtered = useMemo(() => groups.filter((g) => {
    const needle = q.trim().toLowerCase();
    const matchQ = !needle
      || g.name.toLowerCase().includes(needle)
      || (g.jabatan ?? '').toLowerCase().includes(needle)
      || (g.shipName ?? '').toLowerCase().includes(needle);
    const matchShip = !shipId || g.shipId === shipId;
    return matchQ && matchShip;
  }), [groups, q, shipId]);
  const selected: CrewGroup | null =
    groups.find((g) => g.id === selectedId) ?? null;

  if (selected) {
    const urgent = selected.mostUrgent;
    return (
      <>
        <div className="greet">
          <div>
            <button type="button" className="back-link" onClick={() => setSelectedId(null)}>
              <Ico d={ICONS.chevL} size={18} /> Semua kru
            </button>
            <h1>{selected.name}</h1>
            <p>
              {selected.jabatan ?? 'Kru'}
              {selected.shipName ? ` · ${selected.shipName}` : ''}
              {selected.nik ? ` · NIK ${selected.nik}` : ''} ·{' '}
              {selected.docs.length} dokumen
              {selected.alertCount > 0
                ? `, ${selected.alertCount} masuk jendela peringatan` : ', semua aman'}.
            </p>
          </div>
          <div className="date-chip" aria-label={`Kesehatan dokumen ${selected.healthPct}%`}>
            <b>{selected.healthPct}%</b><span>sehat</span>
          </div>
        </div>
        <p className="alert-note" style={{ marginTop: 0, marginBottom: 12 }}>
          Paling mendesak: {urgent.jenis} —{' '}
          {urgent.days_left < 0
            ? `lewat ${Math.abs(urgent.days_left)} hari`
            : urgent.days_left === 0 ? 'habis hari ini'
            : `${urgent.days_left} hari lagi`}
          {' '}(habis {formatDate(urgent.berlaku)}).
        </p>
        <div className="doc-list">
          {selected.docs.map((doc) => (
            <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="greet">
        <div>
          <h1>Kru</h1>
          <p>
            {groups.length} kru terpantau, paling mendesak di atas.
            {totalDocs > docs.length
              ? ` Dari ${docs.length} dokumen terdekat kadaluwarsa dari total ${totalDocs}.`
              : ''}
          </p>
        </div>
      </div>

      <div className="searchbar">
        <label className="search">
          <Ico d={ICONS.search} size={19} />
          <span className="visually-hidden">Cari kru</span>
          <input placeholder="Nama kru, jabatan, kapal…" value={q}
            onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          <span className="visually-hidden">Filter kapal</span>
          <select className="select-ctl" value={shipId}
            onChange={(e) => setShipId(e.target.value)}>
            <option value="">Semua kapal</option>
            {ships.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>

      {loading ? (
        <div className="empty"><h3>Memuat kru…</h3></div>
      ) : docs.length === 0 ? (
        <div className="empty">
          <h3>Belum ada kru</h3>
          <p>Upload master data Excel untuk mulai memantau dokumen kru.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty">
          <h3>Tidak ada yang cocok</h3>
          <p>Coba longgarkan pencarian atau filter kapalnya.</p>
        </div>
      ) : (
        <div className="crew-list">
          {filtered.map((g) => {
            const urgent = g.mostUrgent;
            const ringColor = g.healthPct >= 80 ? 'var(--ok)'
              : g.healthPct >= 50 ? 'var(--warn)' : 'var(--expired)';
            return (
              <button key={g.id} type="button" className="crew-row"
                onClick={() => setSelectedId(g.id)}
                aria-label={`${g.name}, ${g.docs.length} dokumen, ${g.alertCount} alert`}>
                <Ring pct={g.healthPct} color={ringColor} size={56}>
                  <span className="pct num">{g.healthPct}%</span>
                </Ring>
                <span className="crew-main">
                  <span className="crew-name">{g.name}</span>
                  <span className="crew-sub">
                    {g.jabatan ?? 'Kru'}
                    {g.shipName ? ` · ${g.shipName}` : ''} · {g.docs.length} dokumen
                  </span>
                  <span className="crew-urgent">
                    Paling mendesak: {urgent.jenis} —{' '}
                    {urgent.days_left < 0
                      ? `lewat ${Math.abs(urgent.days_left)} hari`
                      : urgent.days_left === 0 ? 'habis hari ini'
                      : `${urgent.days_left} hari lagi`}
                  </span>
                </span>
                <span className="crew-side">
                  <span className={`status ${g.worstStatus.toLowerCase()}`}>
                    {STATUS_LABEL[g.worstStatus]}
                  </span>
                  {g.alertCount > 0 && (
                    <span className="crew-alerts num">{g.alertCount} alert</span>
                  )}
                </span>
                <span className="chev"><Ico d={ICONS.chev} size={20} /></span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

// ─── KALENDER ─────────────────────────────────────────────────────────────────
const STATUS_RANK_UI: Record<AlertStatus, number> = {
  EXPIRED: 0, CRITICAL: 1, WARN: 2, SOON: 3, OK: 4,
};

function KalenderView({ docs, totalDocs, loading, onSelect }: {
  docs: DocumentWithStatus[]; totalDocs: number; loading: boolean;
  onSelect: (d: DocumentWithStatus) => void;
}) {
  const now = new Date();
  const [cursor, setCursor] = useState({
    year: now.getFullYear(), monthIndex: now.getMonth(),
  });
  const [selectedIso, setSelectedIso] = useState(todayISO());
  const today = todayISO();

  const byDate = useMemo(() => {
    const map = new Map<string, DocumentWithStatus[]>();
    for (const d of docs) {
      const arr = map.get(d.berlaku);
      if (arr) arr.push(d);
      else map.set(d.berlaku, [d]);
    }
    map.forEach((arr) => arr.sort((a, b) => a.days_left - b.days_left));
    return map;
  }, [docs]);

  const cells = monthMatrix(cursor.year, cursor.monthIndex);
  const selectedDocs = byDate.get(selectedIso) ?? [];
  const isCurrentMonth = cursor.year === now.getFullYear()
    && cursor.monthIndex === now.getMonth();

  function move(delta: number) {
    setCursor((c) => addMonths(c.year, c.monthIndex, delta));
  }
  function goToday() {
    setCursor({ year: now.getFullYear(), monthIndex: now.getMonth() });
    setSelectedIso(today);
  }

  return (
    <>
      <div className="greet">
        <div>
          <h1>Kalender</h1>
          <p>
            Tanggal habis masa berlaku dokumen. Ketuk tanggal untuk lihat dokumennya.
            {totalDocs > docs.length
              ? ` Dari ${docs.length} dokumen terdekat kadaluwarsa dari total ${totalDocs}.`
              : ''}
          </p>
        </div>
      </div>

      <section className="panel cal-panel" aria-label={`Kalender ${monthLabel(cursor.year, cursor.monthIndex)}`}>
        <div className="cal-head">
          <button type="button" className="cal-nav" onClick={() => move(-1)}
            aria-label="Bulan sebelumnya">
            <Ico d={ICONS.chevL} size={20} />
          </button>
          <h2>{monthLabel(cursor.year, cursor.monthIndex)}</h2>
          <button type="button" className="cal-nav" onClick={() => move(1)}
            aria-label="Bulan berikutnya">
            <Ico d={ICONS.chev} size={20} />
          </button>
          {!isCurrentMonth && (
            <button type="button" className="btn-sm" onClick={goToday}>
              Bulan ini
            </button>
          )}
        </div>
        <div className="cal-weekdays" aria-hidden="true">
          {DAY_NAMES_ID.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="cal-days">
          {cells.map((cell) => {
            const dayDocs = byDate.get(cell.iso) ?? [];
            const worst = dayDocs.reduce<AlertStatus | null>(
              (w, d) => (w === null || STATUS_RANK_UI[d.status] < STATUS_RANK_UI[w]
                ? d.status : w),
              null,
            );
            const classes = [
              'cal-day',
              cell.inMonth ? '' : 'outside',
              cell.iso === today ? 'today' : '',
              cell.iso === selectedIso ? 'selected' : '',
              dayDocs.length > 0 ? 'has-docs' : '',
            ].filter(Boolean).join(' ');
            return (
              <button key={cell.iso} type="button" className={classes}
                onClick={() => setSelectedIso(cell.iso)}
                aria-pressed={cell.iso === selectedIso}
                aria-label={`${longDateID(cell.iso)}${dayDocs.length > 0
                  ? `, ${dayDocs.length} dokumen habis` : ''}${cell.iso === today ? ', hari ini' : ''}`}>
                <span className="cal-day-num num">{cell.day}</span>
                {dayDocs.length > 0 && worst && (
                  <span className="cal-day-mark">
                    <span className="dot" style={{ background: STATUS_COLOR[worst] }} />
                    <span className="num">{dayDocs.length}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden="true">
          {(Object.keys(STATUS_LABEL) as AlertStatus[]).map((s) => (
            <span key={s}>
              <span className="dot" style={{ background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]}
            </span>
          ))}
        </div>
      </section>

      <div className="sec-head">
        <div>
          <h2>{longDateID(selectedIso)}</h2>
          <p>
            {selectedDocs.length === 0
              ? 'Tidak ada dokumen yang habis tanggal ini.'
              : `${selectedDocs.length} dokumen habis tanggal ini.`}
          </p>
        </div>
      </div>
      {loading ? (
        <div className="empty"><h3>Memuat dokumen…</h3></div>
      ) : selectedDocs.length > 0 && (
        <div className="doc-list">
          {selectedDocs.map((doc) => (
            <DocRow key={doc.id} doc={doc} onClick={() => onSelect(doc)} />
          ))}
        </div>
      )}
    </>
  );
}

// ─── LAPORAN ──────────────────────────────────────────────────────────────────
function LaporanView({ docs, ships, totalDocs, loading }: {
  docs: DocumentWithStatus[]; ships: Ship[]; totalDocs: number; loading: boolean;
}) {
  const [scope, setScope] = useState<ReportScope>('akan-kadaluwarsa');
  const [shipId, setShipId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(
    () => filterReportDocs(docs, scope, shipId),
    [docs, scope, shipId],
  );
  const rows = useMemo(() => reportRows(filtered), [filtered]);
  const counts = useMemo(() => countByStatus(filtered), [filtered]);
  const shipName = ships.find((s) => s.id === shipId)?.name;
  const todayText = longDateID(todayISO());

  async function downloadExcel() {
    setDownloading(true);
    setError('');
    try {
      const XLSX = await import('xlsx');
      const aoa: (string | number)[][] = [
        [...REPORT_HEADERS],
        ...rows.map((r) => [
          r.nama, r.jabatan, r.kapal, r.jenis, r.nomor, r.penerbit,
          r.berlaku, r.sisaHari, STATUS_LABEL[r.status],
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [26, 16, 22, 16, 18, 18, 12, 11, 12].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
      XLSX.writeFile(wb, `arkiv-laporan-${todayISO()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat file Excel.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <div className="greet no-print">
        <div>
          <h1>Laporan</h1>
          <p>Rekap dokumen untuk diunduh atau dicetak.</p>
        </div>
      </div>

      <div className="panel no-print">
        <div className="chips" role="group" aria-label="Cakupan laporan"
          style={{ margin: 0, padding: '2px 0 12px' }}>
          {(Object.keys(REPORT_SCOPE_LABEL) as ReportScope[]).map((s) => (
            <button key={s} type="button"
              className={`chip${scope === s ? ' active' : ''}`}
              onClick={() => setScope(s)}>
              {REPORT_SCOPE_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="searchbar" style={{ marginBottom: 0 }}>
          <label>
            <span className="visually-hidden">Filter kapal</span>
            <select className="select-ctl" value={shipId}
              onChange={(e) => setShipId(e.target.value)}>
              <option value="">Semua kapal</option>
              {ships.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn-safety" onClick={downloadExcel}
            disabled={downloading || rows.length === 0}>
            <Ico d={ICONS.download} size={18} />
            {downloading ? 'Membuat Excel…' : 'Unduh Excel'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => window.print()}
            disabled={rows.length === 0}>
            <Ico d={ICONS.printer} size={18} /> Cetak / PDF
          </button>
        </div>
        {error && <p className="error-banner" role="alert" style={{ marginTop: 14 }}>{error}</p>}
        {totalDocs > docs.length && (
          <p className="alert-note" role="status">
            Laporan dihitung dari {docs.length} dokumen terdekat kadaluwarsa
            dari total {totalDocs} dokumen.
          </p>
        )}
      </div>

      <section className="panel report-print" aria-label="Pratinjau laporan">
        <div className="print-only report-print-head">
          <h2>Laporan Dokumen Kru — ARKIV</h2>
          <p>
            {REPORT_SCOPE_LABEL[scope]}
            {shipName ? ` · ${shipName}` : ' · Semua kapal'} · {todayText} ·{' '}
            {rows.length} dokumen
          </p>
        </div>
        <h3 className="no-print">
          {REPORT_SCOPE_LABEL[scope]}{shipName ? ` — ${shipName}` : ''}: {rows.length} dokumen
        </h3>
        <div className="report-summary">
          {(Object.keys(STATUS_LABEL) as AlertStatus[]).map((s) => (
            <span key={s} className="report-count">
              <span className="dot" style={{ background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]} <b className="num">{counts[s]}</b>
            </span>
          ))}
        </div>
        {loading ? (
          <p className="panel-sub" style={{ marginTop: 12 }}>Memuat dokumen…</p>
        ) : rows.length === 0 ? (
          <p className="panel-sub" style={{ marginTop: 12 }}>
            {docs.length === 0
              ? 'Belum ada dokumen. Upload master data Excel dulu.'
              : 'Tidak ada dokumen pada cakupan ini.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="report-table">
              <thead>
                <tr>{REPORT_HEADERS.map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.nama}-${r.jenis}-${r.nomor}-${i}`}>
                    <td>{r.nama}</td>
                    <td>{r.jabatan}</td>
                    <td>{r.kapal}</td>
                    <td>{r.jenis}</td>
                    <td>{r.nomor}</td>
                    <td>{r.penerbit}</td>
                    <td className="num">{r.berlaku}</td>
                    <td className="num">{r.sisaHari}</td>
                    <td>
                      <span className={`status ${r.status.toLowerCase()}`}>
                        {STATUS_LABEL[r.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// ─── KAPAL ────────────────────────────────────────────────────────────────────
function KapalView({ ships, docs, onDone, onShip }: {
  ships: Ship[]; docs: DocumentWithStatus[]; onDone: () => void; onShip: (id: string) => void;
}) {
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
    <>
      <div className="greet"><div>
        <h1>Kapal</h1>
        <p>{ships.length} kapal terdaftar. Ketuk nama kapal untuk lihat dokumennya.</p>
      </div></div>
      {error && <p className="error-banner" role="alert">{error}</p>}

      <div className="panel">
        <h3>{editing ? `Ubah kapal — ${editing.name}` : 'Tambah kapal'}</h3>
        <form onSubmit={save} className="ship-form" style={{ marginTop: 14 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-name">Nama kapal</label>
            <input id="ship-name" className="form-input" required value={form.name}
              placeholder="mis. KM Samudra Jaya"
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-flag">Bendera</label>
            <input id="ship-flag" className="form-input" value={form.flag}
              placeholder="mis. Indonesia"
              onChange={(e) => setForm({ ...form, flag: e.target.value })} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="ship-type">Tipe</label>
            <input id="ship-type" className="form-input" value={form.type}
              placeholder="mis. Bulk carrier"
              onChange={(e) => setForm({ ...form, type: e.target.value })} />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn-safety" disabled={loading}>
              {editing ? 'Simpan' : 'Tambah'}
            </button>
            {editing && (
              <button type="button" className="btn-ghost"
                onClick={() => { setEditing(null); setForm({ name: '', flag: '', type: '' }); }}>
                Batal
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="panel">
        <h3>Daftar kapal</h3>
        {ships.length === 0 ? (
          <p className="panel-sub" style={{ marginTop: 8 }}>Belum ada kapal.</p>
        ) : (
          <div style={{ marginTop: 6 }}>
            {ships.map((s) => {
              const shipDocs = docs.filter((d) => d.crew?.ship_id === s.id);
              const shipAlerts = shipDocs.filter(isAlert).length;
              return (
                <div key={s.id} className="ship-row">
                  <div className="grow">
                    <h4>{s.name}</h4>
                    <p>
                      {s.type ?? 'Kapal'}{s.flag ? ` · ${s.flag}` : ''} ·{' '}
                      {shipDocs.length} dokumen
                      {shipAlerts > 0 ? ` · ${shipAlerts} alert` : ''}
                    </p>
                  </div>
                  <button type="button" className="btn-sm" onClick={() => onShip(s.id)}>
                    Dokumen
                  </button>
                  <button type="button" className="btn-sm"
                    onClick={() => {
                      setEditing(s);
                      setForm({ name: s.name, flag: s.flag ?? '', type: s.type ?? '' });
                    }}>
                    Ubah
                  </button>
                  <button type="button" className="btn-sm danger" onClick={() => del(s)}>
                    Hapus
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

// ─── SHEET DETAIL DOKUMEN (bahasa sertifikat) ─────────────────────────────────
function DocSheet({ doc, onClose, onDelete }: {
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

  const st = doc.status.toLowerCase();
  const cells = [
    { label: 'Nama kru', value: doc.crew?.name ?? '—' },
    { label: 'Kapal', value: doc.crew?.ships?.name ?? '—' },
    { label: 'Jabatan', value: doc.crew?.jabatan ?? '—' },
    { label: 'NIK', value: doc.crew?.nik ?? '—' },
    { label: 'Nomor dokumen', value: doc.nomor ?? '—' },
    { label: 'Penerbit', value: doc.penerbit ?? '—' },
    { label: 'Tanggal terbit', value: formatDate(doc.terbit) },
    { label: 'Berlaku sampai', value: formatDate(doc.berlaku) },
    { label: 'Keterangan', value: doc.ket ?? '—' },
    { label: 'Sumber data', value: doc.sumber ?? '—' },
  ];

  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="sheet sheet-cert" role="dialog" aria-modal="true"
        aria-label={`Dokumen ${doc.jenis} ${doc.crew?.name ?? ''}`}>
        <div className="grab" aria-hidden="true" />
        <div className="serial">
          <span>NO. SERI {doc.nomor ?? '—'}</span>
          <span>{(doc.penerbit ?? '').toUpperCase()}</span>
        </div>
        <span className={`stamp ${st}`} aria-hidden="true">{STAMP_LABEL[doc.status]}</span>
        <h3>{doc.jenis}</h3>
        <p className="sheet-sub">
          {doc.crew?.name ?? 'Tanpa nama'}
          {doc.crew?.jabatan ? ` · ${doc.crew.jabatan}` : ''} — {alertReason(doc)}
        </p>
        {error && <p className="error-banner" role="alert" style={{ marginTop: 14 }}>{error}</p>}
        <div className="detail-grid">
          {cells.map((c) => (
            <div key={c.label} className="cell">
              <span>{c.label}</span><b>{c.value}</b>
            </div>
          ))}
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn-primary" onClick={onClose} autoFocus>
            Tutup
          </button>
          <button type="button" className="btn-danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? 'Menghapus…' : 'Hapus dokumen'}
          </button>
        </div>
      </div>
    </>
  );
}
