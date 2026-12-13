// Pengelompokan dokumen per kru untuk view Kru. Helper murni.
import { isAlert } from './alerts';
import type { AlertStatus, DocumentWithStatus } from './types';

const STATUS_RANK: Record<AlertStatus, number> = {
  EXPIRED: 0, CRITICAL: 1, WARN: 2, SOON: 3, OK: 4,
};

export type CrewGroup = {
  /** crew_id, atau kunci cadangan bila kru tidak terhubung. */
  id: string;
  name: string;
  jabatan: string | null;
  nik: string | null;
  shipId: string | null;
  shipName: string | null;
  docs: DocumentWithStatus[];
  alertCount: number;
  worstStatus: AlertStatus;
  /** Dokumen paling mendesak (sisa hari terkecil). */
  mostUrgent: DocumentWithStatus;
  /** Persen dokumen di luar jendela peringatan, 0-100. */
  healthPct: number;
};

/**
 * Grupkan dokumen per kru, urut kru paling mendesak dulu
 * (dokumen terburuknya paling kecil sisa harinya), lalu nama.
 * Dokumen di dalam grup urut sisa hari terkecil.
 */
export function groupCrew(docs: DocumentWithStatus[]): CrewGroup[] {
  const map = new Map<string, DocumentWithStatus[]>();
  for (const doc of docs) {
    const key = doc.crew?.id ?? doc.crew_id ?? `tanpa-kru:${doc.id}`;
    const arr = map.get(key);
    if (arr) arr.push(doc);
    else map.set(key, [doc]);
  }
  const groups: CrewGroup[] = [];
  map.forEach((list, id) => {
    const sorted = [...list].sort((a, b) => a.days_left - b.days_left);
    const first = sorted[0];
    const alertCount = sorted.filter(isAlert).length;
    const worstStatus = sorted.reduce<AlertStatus>(
      (worst, d) => (STATUS_RANK[d.status] < STATUS_RANK[worst] ? d.status : worst),
      'OK',
    );
    groups.push({
      id,
      name: first.crew?.name ?? 'Tanpa nama',
      jabatan: first.crew?.jabatan ?? null,
      nik: first.crew?.nik ?? null,
      shipId: first.crew?.ship_id ?? null,
      shipName: first.crew?.ships?.name ?? null,
      docs: sorted,
      alertCount,
      worstStatus,
      mostUrgent: first,
      healthPct: Math.round(((sorted.length - alertCount) / sorted.length) * 100),
    });
  });
  return groups.sort((a, b) =>
    a.mostUrgent.days_left - b.mostUrgent.days_left
    || a.name.localeCompare(b.name, 'id-ID'));
}
