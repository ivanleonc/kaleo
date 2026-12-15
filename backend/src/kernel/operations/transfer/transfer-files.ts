import type { Workbook, Worksheet } from 'exceljs';
import {
  EXPORT_CONTENT_TYPES,
  type ExportFile,
  type ExportFormat,
  type ExportValue,
} from '../../../common/export/export.types.js';
import { describeFormat, formatCell } from './transfer-values.js';
import type {
  ParsedValue,
  ReferenceList,
  TransferDefinition,
  TransferField,
} from './transfer.types.js';
import type { RowResult } from './import-engine.js';

type ExcelJs = typeof import('exceljs');

async function loadExcelJs(): Promise<ExcelJs> {
  const loaded = (await import('exceljs')) as unknown as ExcelJs & { default?: ExcelJs };
  return loaded.default ?? loaded;
}

const HEADER_FILL = 'FFE2E8F0';
const REQUIRED_FILL = 'FFDBEAFE';

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function safeFilename(base: string, format: ExportFormat): string {
  const safe = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${safe || 'archivo'}.${format}`;
}

/** Nombre de hoja válido para Excel (31 caracteres, sin []:*?/\). */
function sheetName(name: string): string {
  return name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Datos';
}

function csvCell(value: ExportValue): string {
  if (value === null || value === undefined) return '""';
  if (value instanceof Date) return `"${value.toISOString()}"`;
  const text = String(value);
  // Evita que Excel interprete contenido como fórmula (=, +, -, @).
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: ExportValue[][]): Buffer {
  const lines = [headers.map(csvCell).join(','), ...rows.map((row) => row.map(csvCell).join(','))];
  return Buffer.from(`﻿${lines.join('\r\n')}`, 'utf-8');
}

function importableFields(fields: TransferField[]): TransferField[] {
  return fields.filter((f) => !f.readOnly);
}

function styleHeader(sheet: Worksheet, fields: TransferField[] | null, columnCount: number): void {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FF0F172A' } };
  header.alignment = { vertical: 'middle' };
  for (let col = 1; col <= columnCount; col++) {
    const field = fields?.[col - 1];
    header.getCell(col).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: field?.required ? REQUIRED_FILL : HEADER_FILL },
    };
    if (field?.description || field?.required) {
      header.getCell(col).note = [
        field.required ? 'Obligatorio para crear.' : '',
        field.description ?? '',
        describeFormat(field),
      ]
        .filter(Boolean)
        .join('\n');
    }
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

/** Listas desplegables para campos Sí/No y de opción única. */
function addValidations(sheet: Worksheet, fields: TransferField[], rows: number): void {
  const lastRow = Math.max(rows + 1, 500);
  fields.forEach((field, index) => {
    let formula: string | null = null;
    if (field.type === 'boolean') formula = '"Sí,No"';
    if (field.type === 'enum' && field.options) {
      const list = field.options.map((o) => o.label).join(',');
      if (list.length < 250) formula = `"${list}"`;
    }
    if (!formula) return;
    const column = sheet.getColumn(index + 1).letter;
    for (let row = 2; row <= lastRow; row++) {
      sheet.getCell(`${column}${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: true,
        errorTitle: field.header,
        error: `Elige un valor de la lista: ${formula.replace(/"/g, '')}`,
      };
    }
  });
}

function addDataSheet(
  workbook: Workbook,
  name: string,
  fields: TransferField[],
  rows: Array<Record<string, ParsedValue>>,
  options: { validations?: boolean } = {},
): void {
  const sheet = workbook.addWorksheet(sheetName(name));
  sheet.columns = fields.map((field) => ({
    header: field.required && !field.readOnly ? `${field.header} *` : field.header,
    key: field.key,
    width: field.width ?? Math.max(14, Math.min(40, field.header.length + 6)),
  }));
  for (const row of rows) {
    sheet.addRow(fields.map((field) => formatCell(field, row[field.key] ?? null)));
  }
  styleHeader(sheet, fields, fields.length);
  if (options.validations) addValidations(sheet, fields, rows.length);
}

function addInstructionsSheet(workbook: Workbook, definition: TransferDefinition): void {
  const spec = definition.data!;
  const sheet = workbook.addWorksheet('Instrucciones');
  sheet.columns = [
    { header: 'Columna', key: 'header', width: 28 },
    { header: 'Obligatoria', key: 'required', width: 14 },
    { header: 'Formato', key: 'format', width: 46 },
    { header: 'Ejemplo', key: 'example', width: 26 },
    { header: 'Descripción', key: 'description', width: 60 },
  ];
  for (const field of importableFields(spec.fields)) {
    sheet.addRow({
      header: field.header,
      required: field.required ? 'Sí (para crear)' : 'No',
      format: describeFormat(field),
      example: field.example ?? '',
      description: field.description ?? '',
    });
  }
  sheet.addRow({});
  const notes = [
    `Cómo se reconoce un registro existente: ${spec.keyHint}`,
    'Modos de importación: "Solo crear" omite los existentes; "Crear y actualizar" también los modifica; "Solo actualizar" no crea nada.',
    'Al actualizar, una celda vacía conserva el valor actual.',
    'Las columnas marcadas con * son obligatorias para crear. Puedes borrar las columnas que no uses.',
    'Antes de importar verás una vista previa con lo que se creará, actualizará u omitirá.',
    ...(spec.importNotice ? [spec.importNotice] : []),
  ];
  for (const note of notes) {
    const row = sheet.addRow({ header: note });
    sheet.mergeCells(`A${row.number}:E${row.number}`);
    row.getCell(1).alignment = { wrapText: true, vertical: 'top' };
    row.height = 30;
  }
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  sheet.eachRow((row) => row.eachCell((cell) => (cell.alignment = { wrapText: true, vertical: 'top' })));
}

function addReferenceSheet(workbook: Workbook, lists: ReferenceList[]): void {
  const usable = lists.filter((list) => list.values.length > 0);
  if (usable.length === 0) return;
  const sheet = workbook.addWorksheet('Valores');
  sheet.columns = usable.map((list) => ({ header: list.title, key: list.title, width: 30 }));
  const longest = Math.max(...usable.map((list) => list.values.length));
  for (let index = 0; index < longest; index++) {
    sheet.addRow(usable.map((list) => list.values[index] ?? ''));
  }
  styleHeader(sheet, null, usable.length);
}

async function newWorkbook(): Promise<Workbook> {
  const workbook = new (await loadExcelJs()).Workbook();
  workbook.creator = 'Kaleo';
  workbook.created = new Date();
  return workbook;
}

async function workbookFile(workbook: Workbook, filename: string): Promise<ExportFile> {
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return { buffer, filename, contentType: EXPORT_CONTENT_TYPES.xlsx };
}

/**
 * Archivo en el formato de importación: la hoja de datos va primero (es la
 * que lee el importador), seguida de instrucciones y valores válidos.
 * Como plantilla va vacía: los ejemplos están en "Instrucciones" para que
 * no se importen por error.
 */
export async function buildDataFile(
  definition: TransferDefinition,
  rows: Array<Record<string, ParsedValue>>,
  format: ExportFormat,
  options: { template: boolean; references?: ReferenceList[]; filename?: string },
): Promise<ExportFile> {
  const spec = definition.data!;
  const fields = options.template ? importableFields(spec.fields) : spec.fields;
  const dataRows = options.template ? [] : rows;
  const filename =
    options.filename ??
    safeFilename(
      options.template ? `plantilla-${definition.fileBase}` : `${definition.fileBase}-${today()}`,
      format,
    );

  if (format === 'csv') {
    return {
      buffer: toCsv(
        fields.map((f) => f.header),
        dataRows.map((row) => fields.map((f) => formatCell(f, row[f.key] ?? null))),
      ),
      filename,
      contentType: EXPORT_CONTENT_TYPES.csv,
    };
  }

  const workbook = await newWorkbook();
  addDataSheet(workbook, definition.sheetName, fields, dataRows, { validations: true });
  addInstructionsSheet(workbook, definition);
  addReferenceSheet(workbook, options.references ?? []);
  return workbookFile(workbook, filename);
}

/**
 * Filas omitidas o con error, con su número de fila y el motivo, en el
 * mismo formato de importación: se corrigen y se vuelve a subir el archivo.
 */
export async function buildIssuesReport(
  definition: TransferDefinition,
  issues: Array<{ values: Record<string, string>; result: RowResult }>,
): Promise<ExportFile> {
  const fields = importableFields(definition.data!.fields);
  const workbook = await newWorkbook();
  const sheet = workbook.addWorksheet(sheetName(definition.sheetName));
  sheet.columns = [
    ...fields.map((field) => ({
      header: field.required ? `${field.header} *` : field.header,
      key: field.key,
      width: field.width ?? Math.max(14, Math.min(40, field.header.length + 6)),
    })),
    { header: 'Fila original', key: '__row', width: 12 },
    { header: 'Resultado', key: '__action', width: 14 },
    { header: 'Motivo', key: '__message', width: 60 },
  ];
  for (const issue of issues) {
    const row = sheet.addRow([
      ...fields.map((field) => issue.values[field.key] ?? ''),
      issue.result.row,
      issue.result.action === 'error' ? 'Error' : 'Omitida',
      issue.result.message ?? '',
    ]);
    const tone = issue.result.action === 'error' ? 'FFFEE2E2' : 'FFFEF3C7';
    row.getCell(fields.length + 3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: tone } };
  }
  styleHeader(sheet, fields, fields.length + 3);
  return workbookFile(
    workbook,
    safeFilename(`revisar-${definition.fileBase}-${today()}`, 'xlsx'),
  );
}

/** Copia completa: una hoja por recurso + una hoja de resumen al final. */
export async function buildWorkbook(
  sheets: Array<{ definition: TransferDefinition; rows: Array<Record<string, ParsedValue>> }>,
  companyName: string,
): Promise<ExportFile> {
  const workbook = await newWorkbook();
  for (const { definition, rows } of sheets) {
    addDataSheet(workbook, definition.sheetName, definition.data!.fields, rows);
  }
  const summary = workbook.addWorksheet('Resumen');
  summary.columns = [
    { header: 'Hoja', key: 'sheet', width: 28 },
    { header: 'Registros', key: 'count', width: 14 },
    { header: 'Se reconoce por', key: 'key', width: 70 },
  ];
  for (const { definition, rows } of sheets) {
    summary.addRow({ sheet: definition.sheetName, count: rows.length, key: definition.data!.keyHint });
  }
  summary.addRow({});
  const note = summary.addRow({
    sheet: `Copia de ${companyName} generada el ${today()}. Cada hoja se puede reimportar desde Operaciones eligiendo el recurso correspondiente.`,
  });
  summary.mergeCells(`A${note.number}:C${note.number}`);
  note.getCell(1).alignment = { wrapText: true };
  note.height = 32;
  styleHeader(summary, null, 3);
  return workbookFile(workbook, safeFilename(`copia-completa-${today()}`, 'xlsx'));
}
