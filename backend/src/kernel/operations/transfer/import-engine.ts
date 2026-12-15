import { BadRequestException } from '@nestjs/common';
import { normalizeToken, parseCell } from './transfer-values.js';
import {
  RowError,
  type DataSpec,
  type ImportMode,
  type ParsedRow,
  type RowAction,
  type RowPlan,
  type TransferField,
  type TransferScope,
} from './transfer.types.js';

export const DEFAULT_MAX_IMPORT_ROWS = 2000;

/** Fila cruda del archivo: valores por clave de campo + número de fila. */
export interface RawRecord {
  row: number;
  values: Record<string, string>;
}

export interface HeaderMapping {
  matched: Array<{ header: string; field: string; label: string }>;
  unknown: string[];
  missingRequired: string[];
}

export interface RowResult {
  row: number;
  key: string;
  action: RowAction;
  message?: string;
  notes?: string[];
}

export interface ImportCounts {
  create: number;
  update: number;
  skip: number;
  error: number;
}

/** Reconoce encabezados por clave, encabezado visible o alias. */
export function mapHeaders(
  headerRow: string[],
  fields: TransferField[],
): { mapping: HeaderMapping; columns: Array<TransferField | null> } {
  const lookup = new Map<string, TransferField>();
  for (const field of fields) {
    if (field.readOnly) continue;
    for (const name of [field.key, field.header, ...(field.aliases ?? [])]) {
      lookup.set(normalizeToken(name), field);
    }
  }

  const used = new Set<string>();
  const mapping: HeaderMapping = { matched: [], unknown: [], missingRequired: [] };
  const columns = headerRow.map((header) => {
    const text = (header ?? '').trim();
    if (!text) return null;
    const field = lookup.get(normalizeToken(text));
    if (!field || used.has(field.key)) {
      // Las columnas de solo lectura de una exportación no son un error.
      const readOnly = fields.find((f) => f.readOnly && normalizeToken(f.header) === normalizeToken(text));
      if (!readOnly) mapping.unknown.push(text);
      return null;
    }
    used.add(field.key);
    mapping.matched.push({ header: text, field: field.key, label: field.header });
    return field;
  });

  mapping.missingRequired = fields
    .filter((field) => field.required && !field.readOnly && !used.has(field.key))
    .map((field) => field.header);

  return { mapping, columns };
}

/** Matriz → filas con valores por campo. Ignora filas vacías. */
export function matrixToRecords(
  matrix: string[][],
  fields: TransferField[],
  maxRows = DEFAULT_MAX_IMPORT_ROWS,
): { mapping: HeaderMapping; records: RawRecord[] } {
  const headerIndex = matrix.findIndex((row) => row.some((cell) => (cell ?? '').trim() !== ''));
  if (headerIndex < 0) throw new BadRequestException('El archivo está vacío');

  const { mapping, columns } = mapHeaders(matrix[headerIndex]!, fields);
  if (mapping.matched.length === 0) {
    throw new BadRequestException(
      'No reconocimos ninguna columna. Descarga la plantilla y usa sus encabezados en la primera fila.',
    );
  }

  const records: RawRecord[] = [];
  matrix.slice(headerIndex + 1).forEach((cells, offset) => {
    const values: Record<string, string> = {};
    columns.forEach((field, index) => {
      if (!field) return;
      const value = (cells[index] ?? '').trim();
      if (value) values[field.key] = value;
    });
    if (Object.keys(values).length > 0) {
      records.push({ row: headerIndex + offset + 2, values });
    }
  });

  if (records.length === 0) throw new BadRequestException('El archivo no tiene filas con datos');
  if (records.length > maxRows) {
    throw new BadRequestException(
      `El archivo tiene ${records.length.toLocaleString('es-CO')} filas; el máximo es ${maxRows.toLocaleString('es-CO')}. Divídelo en varios archivos.`,
    );
  }
  return { mapping, records };
}

/** Convierte las celdas según el tipo de cada campo. Junta todos los errores. */
export function parseRecord(record: RawRecord, fields: TransferField[]): ParsedRow {
  const parsed: ParsedRow = {};
  const errors: string[] = [];
  for (const field of fields) {
    if (field.readOnly) continue;
    try {
      parsed[field.key] = parseCell(field, record.values[field.key]);
    } catch (error) {
      errors.push((error as Error).message);
    }
  }
  if (errors.length > 0) throw new RowError(errors.join(' · '));
  return parsed;
}

function requiredForCreate(parsed: ParsedRow, fields: TransferField[]): string[] {
  return fields
    .filter((f) => f.required && !f.readOnly)
    .filter((f) => {
      const value = parsed[f.key];
      return value === undefined || (Array.isArray(value) && value.length === 0);
    })
    .map((f) => f.header);
}

export interface PlannedRecord {
  record: RawRecord;
  result: RowResult;
  plan?: RowPlan;
}

/**
 * Valida y decide qué pasará con cada fila sin escribir nada. Lo usan la
 * vista previa y el job (que vuelve a planear con datos frescos).
 */
export async function planRecords<TCtx>(
  spec: DataSpec<TCtx>,
  records: RawRecord[],
  mode: ImportMode,
  ctx: TCtx,
  scope: TransferScope,
): Promise<PlannedRecord[]> {
  const seen = new Map<string, number>();
  const planned: PlannedRecord[] = [];

  for (const record of records) {
    let plan: RowPlan | undefined;
    let result: RowResult;
    try {
      const parsed = parseRecord(record, spec.fields);
      plan = await spec.plan(parsed, ctx, scope);

      const seenKey = plan.key.toLowerCase();
      const firstRow = seen.get(seenKey);
      if (firstRow !== undefined) {
        throw new RowError(`Repetido: "${plan.key}" ya aparece en la fila ${firstRow}`);
      }
      seen.set(seenKey, record.row);

      const exists = Boolean(plan.existingId);
      if (plan.skipReason) {
        result = { row: record.row, key: plan.key, action: 'skip', message: plan.skipReason };
      } else if (exists && mode === 'create') {
        result = {
          row: record.row,
          key: plan.key,
          action: 'skip',
          message: `${plan.existsLabel ?? 'Ya existe'}; se dejó igual`,
        };
      } else if (!exists && mode === 'update') {
        result = { row: record.row, key: plan.key, action: 'skip', message: 'No existe; no se creó' };
      } else if (!exists) {
        const missing = requiredForCreate(parsed, spec.fields);
        if (missing.length > 0) {
          throw new RowError(`Para crear falta: ${missing.join(', ')}`);
        }
        result = { row: record.row, key: plan.key, action: 'create', notes: plan.notes };
      } else {
        result = { row: record.row, key: plan.key, action: 'update', notes: plan.notes };
      }
    } catch (error) {
      result = {
        row: record.row,
        key: plan?.key ?? firstValue(record),
        action: 'error',
        message: friendlyError(error),
      };
      plan = undefined;
    }
    planned.push({ record, result, plan });
  }

  return planned;
}

export function countResults(results: RowResult[]): ImportCounts {
  const counts: ImportCounts = { create: 0, update: 0, skip: 0, error: 0 };
  for (const result of results) counts[result.action]++;
  return counts;
}

function firstValue(record: RawRecord): string {
  return Object.values(record.values)[0] ?? `Fila ${record.row}`;
}

/** Ejecuta las filas planeadas. Un error de una fila no detiene las demás. */
export async function applyPlanned<TCtx>(
  spec: DataSpec<TCtx>,
  planned: PlannedRecord[],
  ctx: TCtx,
  scope: TransferScope,
  onProgress?: (processed: number) => Promise<void>,
): Promise<RowResult[]> {
  const results: RowResult[] = [];
  let processed = 0;
  for (const item of planned) {
    const { result, plan } = item;
    if ((result.action === 'create' || result.action === 'update') && plan) {
      try {
        await spec.apply(result.action, plan, ctx, scope);
        results.push(result);
      } catch (error) {
        results.push({ ...result, action: 'error', message: friendlyError(error) });
      }
    } else {
      results.push(result);
    }
    processed++;
    if (onProgress && (processed % 25 === 0 || processed === planned.length)) {
      await onProgress(processed);
    }
  }
  return results;
}

/** Mensaje de una excepción de Nest/HTTP o de un Error común. */
export function friendlyError(error: unknown): string {
  const response = (error as { getResponse?: () => unknown }).getResponse?.();
  if (response && typeof response === 'object') {
    const message = (response as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join(' · ');
    if (typeof message === 'string') return message;
  }
  return (error as Error)?.message ?? 'Error desconocido';
}
