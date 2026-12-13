export type Ship = {
  id: string;
  name: string;
  flag: string | null;
  type: string | null;
  created_at: string;
};

export type Crew = {
  id: string;
  ship_id: string;
  name: string;
  jabatan: string | null;
  nik: string | null;
  created_at: string;
};

export type ArkivDocument = {
  id: string;
  crew_id: string;
  jenis: string;
  nomor: string | null;
  penerbit: string | null;
  terbit: string | null;
  berlaku: string;
  ket: string | null;
  sumber: string | null;
  created_at: string;
};

export type DocumentRow = ArkivDocument & {
  crew: (Crew & { ships: Ship | null }) | null;
};

export type ImportRole =
  | 'nama' | 'kapal' | 'jabatan' | 'nik' | 'jenis'
  | 'nomor' | 'penerbit' | 'terbit' | 'berlaku' | 'ket';

export type ParsedRow = Record<string, string | number | null>;

export type ColumnInfo = {
  name: string;
  sample: (string | number | null)[];
  empty_count: number;
  guessed_role: ImportRole | null;
};

export type UploadIssue = {
  type:
    | 'missing_date' | 'invalid_date' | 'empty_required'
    | 'duplicate_file' | 'duplicate_db'
    | 'missing_name' | 'missing_jenis';
  row: number;
  col: string;
  message: string;
};

/** Ringkasan hasil pemeriksaan file sebelum disimpan. */
export type UploadSummary = {
  total_rows: number;
  /** Baris lolos pemeriksaan file (termasuk duplikat DB yang ditandai). */
  valid_rows: number;
  invalid_date_rows: number;
  empty_rows: number;
  duplicate_file_rows: number;
  duplicate_db_rows: number;
};

export type UploadPreview = {
  columns: ColumnInfo[];
  issues: UploadIssue[];
  issues_truncated?: boolean;
  preview_rows: ParsedRow[];
  total_rows: number;
  mapping: Record<string, string>;
  summary: UploadSummary;
};

export type AlertStatus = 'EXPIRED' | 'CRITICAL' | 'WARN' | 'SOON' | 'OK';

export type DocumentWithStatus = DocumentRow & {
  days_left: number;
  status: AlertStatus;
};
