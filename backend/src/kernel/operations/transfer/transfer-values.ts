import type { ExportValue } from '../../../common/export/export.types.js';
import type { ParsedValue, TransferField, TransferOption } from './transfer.types.js';

/** Minúsculas, sin tildes, espacios y guiones como `_`. Para comparar textos. */
export function normalizeToken(value: string): string {
  return value
    .replace(/^﻿/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s\-./]+/g, '_')
    .replace(/[^a-z0-9_*]/g, '')
    .replace(/\*+$/, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Clave de búsqueda insensible a mayúsculas, tildes y espacios repetidos. */
export function matchKey(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}

const TRUE_VALUES = new Set(['si', 'yes', 'true', '1', 'x', 'verdadero', 'activo', 'activa', 's', 'y']);
const FALSE_VALUES = new Set(['no', 'false', '0', 'falso', 'inactivo', 'inactiva', 'n']);

export function parseBoolean(raw: string): boolean | null {
  const token = matchKey(raw);
  if (TRUE_VALUES.has(token)) return true;
  if (FALSE_VALUES.has(token)) return false;
  return null;
}

/**
 * Números en formato latino (1.234,56) o anglosajón (1,234.56). El último
 * separador que aparece se toma como decimal si le siguen 1–2 o más de 3
 * dígitos; con exactamente 3 se interpreta como miles.
 */
export function parseNumber(raw: string): number | null {
  let text = raw.trim().replace(/[\s$€]/g, '');
  if (!text) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    text = text.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const parts = text.split(sep);
    const tail = parts[parts.length - 1] ?? '';
    if (parts.length > 2 || tail.length === 3) {
      text = parts.join('');
    } else {
      text = parts.join('.');
    }
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Lista separada por coma, punto y coma, barra vertical o salto de línea. */
export function parseList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw.split(/[;,|\n]/)) {
    const value = item.trim();
    const key = matchKey(value);
    if (value && !seen.has(key)) {
      seen.add(key);
      result.push(value);
    }
  }
  return result;
}

export function matchOption(raw: string, options: TransferOption[]): TransferOption | null {
  const token = matchKey(raw);
  return (
    options.find((option) => matchKey(option.value) === token || matchKey(option.label) === token) ??
    null
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Fecha en ISO (AAAA-MM-DD), DD/MM/AAAA o serial de Excel. */
export function parseDate(raw: string): string | null {
  const text = raw.trim();
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (match) return isoDate(+match[1]!, +match[2]!, +match[3]!);
  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (match) return isoDate(+match[3]!, +match[2]!, +match[1]!);
  if (/^\d{5}$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(text) * 86_400_000);
    return date.toISOString().slice(0, 10);
  }
  return null;
}

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Convierte una celda al tipo del campo. Devuelve `undefined` para celdas
 * vacías y lanza un mensaje legible si el formato no es válido.
 */
export function parseCell(field: TransferField, raw: string | undefined): ParsedValue {
  const text = (raw ?? '').trim();
  if (!text) return undefined;

  if (field.maxLength && field.type !== 'list' && text.length > field.maxLength) {
    throw new Error(`${field.header}: máximo ${field.maxLength} caracteres`);
  }

  switch (field.type) {
    case 'text':
      return text;
    case 'email': {
      const email = text.toLowerCase();
      if (!EMAIL_RE.test(email)) throw new Error(`${field.header}: "${text}" no es un correo válido`);
      return email;
    }
    case 'number': {
      const value = parseNumber(text);
      if (value === null) throw new Error(`${field.header}: "${text}" no es un número`);
      if (field.min !== undefined && value < field.min) {
        throw new Error(`${field.header}: debe ser mayor o igual a ${field.min}`);
      }
      return value;
    }
    case 'boolean': {
      const value = parseBoolean(text);
      if (value === null) throw new Error(`${field.header}: usa "Sí" o "No"`);
      return value;
    }
    case 'enum': {
      const option = matchOption(text, field.options ?? []);
      if (!option) {
        throw new Error(
          `${field.header}: "${text}" no es válido. Usa: ${(field.options ?? []).map((o) => o.label).join(', ')}`,
        );
      }
      return option.value;
    }
    case 'list': {
      const items = parseList(text);
      if (!field.options) return items;
      return items.map((item) => {
        const option = matchOption(item, field.options!);
        if (!option) {
          throw new Error(
            `${field.header}: "${item}" no es válido. Usa: ${field.options!.map((o) => o.label).join(', ')}`,
          );
        }
        return option.value;
      });
    }
    case 'date': {
      const value = parseDate(text);
      if (!value) throw new Error(`${field.header}: "${text}" no es una fecha (usa AAAA-MM-DD)`);
      return value;
    }
  }
}

/** Valor para escribir en una celda (plantilla y exportación de datos). */
export function formatCell(field: TransferField, value: ParsedValue | null): ExportValue {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'boolean') return value ? 'Sí' : 'No';
  if (field.type === 'enum') {
    return field.options?.find((o) => o.value === value)?.label ?? String(value);
  }
  if (Array.isArray(value)) {
    const labels = value.map((item) => field.options?.find((o) => o.value === item)?.label ?? item);
    return labels.join(', ');
  }
  return value as ExportValue;
}

/** Descripción del formato esperado, para la hoja de instrucciones. */
export function describeFormat(field: TransferField): string {
  switch (field.type) {
    case 'email':
      return 'Correo electrónico';
    case 'number':
      return field.min !== undefined ? `Número (mínimo ${field.min})` : 'Número';
    case 'boolean':
      return 'Sí / No';
    case 'enum':
      return `Uno de: ${(field.options ?? []).map((o) => o.label).join(', ')}`;
    case 'list':
      return field.options
        ? `Lista separada por comas: ${field.options.map((o) => o.label).join(', ')}`
        : 'Lista separada por comas';
    case 'date':
      return 'Fecha AAAA-MM-DD';
    default:
      return field.maxLength ? `Texto (máx. ${field.maxLength})` : 'Texto';
  }
}
