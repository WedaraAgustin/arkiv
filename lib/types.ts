export type DocType = {
  id: string;
  name: string;
  warn_months: number;
  created_at: string;
};

export type Document = {
  id: string;
  person_name: string;
  doc_type: string;
  doc_number: string | null;
  issue_date: string | null;
  expiry_date: string;
  notes: string | null;
  created_at: string;
};

export type ParsedRow = Record<string, string | number | null>;

export type ColumnInfo = {
  name: string;
  sample: (string | number | null)[];
  empty_count: number;
  guessed_role: 'nama' | 'jenis' | 'nomor' | 'tanggal_terbit' | 'tanggal_exp' | 'catatan' | null;
};

export type UploadIssue = {
  type: 'missing_date' | 'invalid_date' | 'empty_required' | 'duplicate';
  row: number;
  col: string;
  message: string;
};

export type UploadPreview = {
  columns: ColumnInfo[];
  issues: UploadIssue[];
  preview_rows: ParsedRow[];
  total_rows: number;
  mapping: Record<string, string>;
};

export type AlertStatus = 'EXPIRED' | 'CRITICAL' | 'WARN' | 'SOON' | 'OK';

export type DocumentWithStatus = Document & {
  days_left: number;
  status: AlertStatus;
  warn_months: number;
};
