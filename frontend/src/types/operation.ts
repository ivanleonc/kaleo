export type OperationKind = 'export' | 'report' | 'import';
export type OperationStatus = 'pending' | 'processing' | 'ready' | 'failed';
export type ImportMode = 'create' | 'upsert' | 'update';
export type ExportLayout = 'report' | 'data';
export type ImportRowAction = 'create' | 'update' | 'skip' | 'error';

export interface ImportRowResult {
  row: number;
  key: string;
  action: ImportRowAction;
  message?: string;
  notes?: string[];
}

export interface ImportCounts {
  create: number;
  update: number;
  skip: number;
  error: number;
}

export interface ImportResultSummary {
  mode?: ImportMode;
  total?: number;
  counts?: ImportCounts;
  rows?: ImportRowResult[];
  /** Formato anterior (solo sedes). */
  created?: number;
  failed?: number;
}

export interface Operation {
  id: string;
  kind: OperationKind;
  resource: string;
  resource_label?: string;
  format: string | null;
  status: OperationStatus;
  filename: string | null;
  content_type: string | null;
  result: ImportResultSummary | null;
  error: string | null;
  params?: {
    layout?: ExportLayout;
    mode?: ImportMode;
    fileName?: string;
    rows?: number;
    filters?: Record<string, string>;
    columns?: string[];
  } | null;
  progress?: { processed: number; total: number } | null;
  size?: number | null;
  created_at: string;
  completed_at: string | null;
}

// ─── Catálogo (GET /operations/catalog) ──────────────────────────────────────

export type TransferFieldType = 'text' | 'email' | 'number' | 'boolean' | 'enum' | 'list' | 'date';

export interface TransferOption {
  value: string;
  label: string;
}

export interface TransferField {
  key: string;
  header: string;
  type: TransferFieldType;
  required?: boolean;
  options?: TransferOption[];
  maxLength?: number;
  min?: number;
  example?: string;
  description?: string;
  readOnly?: boolean;
}

export interface TransferFilter {
  key: string;
  label: string;
  type: 'select' | 'text' | 'date';
  options?: TransferOption[];
}

export interface TransferResource {
  key: string;
  label: string;
  description: string;
  group: string;
  report: { columns: Array<{ id: string; header: string }>; filters: TransferFilter[] } | null;
  data: {
    canExport: boolean;
    modes: ImportMode[];
    keyHint: string;
    maxRows: number;
    importNotice: string | null;
    fields: TransferField[];
  } | null;
}

export interface TransferCatalog {
  resources: TransferResource[];
  workbook: boolean;
}

export interface ImportPreview {
  resource: string;
  mode: ImportMode;
  fileName: string;
  totalRows: number;
  headers: {
    matched: Array<{ header: string; field: string; label: string }>;
    unknown: string[];
    missingRequired: string[];
  };
  counts: ImportCounts;
  rows: ImportRowResult[];
  truncated: boolean;
}

export interface ExportRequest {
  layout: ExportLayout;
  format: 'csv' | 'xlsx';
  filters?: Record<string, string>;
  columns?: string[];
}
