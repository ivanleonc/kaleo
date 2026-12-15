/**
 * Centro de importación y exportación.
 *
 * Cada recurso (sedes, miembros, terceros, productos…) se describe UNA vez
 * como `TransferDefinition`. A partir de esa definición el motor genera:
 * plantilla, vista previa, importación en segundo plano, reporte de errores,
 * exportación "para editar y reimportar", reporte de presentación y la copia
 * completa. La pantalla de Operaciones se arma con el catálogo que expone el
 * backend, así que agregar un recurso nuevo es escribir su definición y
 * registrarla en `TRANSFER_DEFINITIONS` (transfer.module.ts).
 */
import type { ExportFile, ExportFormat } from '../../../common/export/export.types.js';

/** Tipos de celda que entiende el motor. */
export type TransferFieldType =
  | 'text'
  | 'email'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'list'
  | 'date';

export interface TransferOption {
  value: string;
  label: string;
}

export interface TransferField {
  /** Clave interna, estable: es el contrato con plantillas y exportaciones. */
  key: string;
  /** Encabezado que se escribe en plantillas y exportaciones. */
  header: string;
  /** Otros encabezados aceptados al importar (sin tildes, minúsculas). */
  aliases?: string[];
  type: TransferFieldType;
  /** Obligatorio para crear. Al actualizar, una celda vacía conserva el valor. */
  required?: boolean;
  /** Para `enum` (y `list` con valores cerrados). */
  options?: TransferOption[];
  maxLength?: number;
  min?: number;
  example?: string;
  description?: string;
  /** Solo exportación (ej: "Miembros asignados"): se ignora al importar. */
  readOnly?: boolean;
  width?: number;
}

/** Valor ya convertido por el motor según el tipo del campo. */
export type ParsedValue = string | number | boolean | string[] | undefined;
export type ParsedRow = Record<string, ParsedValue>;

export type ImportMode = 'create' | 'upsert' | 'update';
export type RowAction = 'create' | 'update' | 'skip' | 'error';

/** Lo que decide el recurso para una fila válida. */
export interface RowPlan<TPayload = unknown> {
  /** Identificador legible de la fila (código, correo, SKU…). */
  key: string;
  /** Registro existente que coincide con la fila, si lo hay. */
  existingId: string | null;
  payload: TPayload;
  /** Avisos que no impiden importar (ej: "Se creará la categoría X"). */
  notes?: string[];
  /** Motivo al omitir un existente en "Solo crear" (por defecto "Ya existe"). */
  existsLabel?: string;
  /** La fila no se puede aplicar aunque el formato sea correcto. */
  skipReason?: string;
}

export class RowError extends Error {}

export interface ReferenceList {
  title: string;
  values: string[];
}

export interface TransferFilter {
  key: string;
  label: string;
  type: 'select' | 'text' | 'date';
  options?: TransferOption[];
}

export interface TransferScope {
  companyId: string;
  actorId: string;
}

export interface ReportExportParams {
  filters: Record<string, string | undefined>;
  columns?: string[];
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  format: ExportFormat;
}

/** Exportación de presentación: las mismas columnas que la tabla. */
export interface ReportSpec {
  permission: string;
  columns: Array<{ id: string; header: string }>;
  filters?: TransferFilter[];
  generate(scope: TransferScope, params: ReportExportParams): Promise<ExportFile>;
}

/** Formato de datos: plantilla, importación y exportación para reimportar. */
export interface DataSpec<TCtx = unknown, TPayload = unknown> {
  readPermission: string;
  createPermission: string;
  updatePermission: string;
  fields: TransferField[];
  /** Cómo se reconoce un registro existente, en palabras. */
  keyHint: string;
  /** Tope de filas por archivo. */
  maxRows?: number;
  /** Modos admitidos. Por defecto todos. */
  modes?: ImportMode[];
  /** Aviso fijo para quien importa (ej: "Se enviará una invitación por correo"). */
  importNotice?: string;
  loadContext(scope: TransferScope): Promise<TCtx>;
  /** Registros actuales en el formato de los campos (para editar y reimportar). */
  exportRows(scope: TransferScope, ctx: TCtx): Promise<Array<Record<string, ParsedValue>>>;
  /** Valores válidos para la hoja "Valores" (roles, sedes, unidades…). */
  referenceLists?(ctx: TCtx): ReferenceList[];
  /** Valida reglas del dominio y resuelve referencias. Lanza `RowError`. */
  plan(row: ParsedRow, ctx: TCtx, scope: TransferScope): Promise<RowPlan<TPayload>> | RowPlan<TPayload>;
  /** Aplica la fila. Debe usar los servicios del dominio (validan y auditan). */
  apply(
    action: 'create' | 'update',
    plan: RowPlan<TPayload>,
    ctx: TCtx,
    scope: TransferScope,
  ): Promise<void>;
}

export interface TransferDefinition<TCtx = any, TPayload = any> {
  key: string;
  label: string;
  description: string;
  /** Agrupa la lista en pantalla: "Empresa", "Comercial", "Actividad"… */
  group: string;
  /** Módulo que debe tener la empresa (los core.* siempre están). */
  moduleCode?: string;
  sheetName: string;
  fileBase: string;
  report?: ReportSpec;
  data?: DataSpec<TCtx, TPayload>;
}
