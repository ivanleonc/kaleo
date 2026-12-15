import type { BadgeVariant } from '@/types/ui';
import type {
  ImportCounts,
  ImportMode,
  ImportRowAction,
  Operation,
  OperationStatus,
  TransferField,
} from '@/types/operation';

export const IMPORT_MODE_INFO: Record<ImportMode, { label: string; description: string }> = {
  create: {
    label: 'Solo crear',
    description: 'Agrega los registros nuevos. Los que ya existen se dejan igual.',
  },
  upsert: {
    label: 'Crear y actualizar',
    description: 'Agrega los nuevos y actualiza los existentes con los datos del archivo.',
  },
  update: {
    label: 'Solo actualizar',
    description: 'Modifica los existentes. No crea nada nuevo.',
  },
};

export const ACTION_INFO: Record<ImportRowAction, { label: string; variant: BadgeVariant }> = {
  create: { label: 'Se creará', variant: 'success' },
  update: { label: 'Se actualizará', variant: 'info' },
  skip: { label: 'Se omitirá', variant: 'warning' },
  error: { label: 'Error', variant: 'danger' },
};

/** Mismas etiquetas en pasado, para resultados ya aplicados. */
export const RESULT_INFO: Record<ImportRowAction, { label: string; variant: BadgeVariant }> = {
  create: { label: 'Creada', variant: 'success' },
  update: { label: 'Actualizada', variant: 'info' },
  skip: { label: 'Omitida', variant: 'warning' },
  error: { label: 'Error', variant: 'danger' },
};

export const STATUS_INFO: Record<OperationStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: 'En cola', variant: 'neutral' },
  processing: { label: 'Procesando', variant: 'info' },
  ready: { label: 'Lista', variant: 'success' },
  failed: { label: 'Fallida', variant: 'danger' },
};

export function isActive(operation: Operation): boolean {
  return operation.status === 'pending' || operation.status === 'processing';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('es-CO')} ${count === 1 ? one : many}`;
}

/** Conteos de una importación terminada (formato nuevo o el anterior de sedes). */
export function importCounts(operation: Operation): ImportCounts | null {
  const result = operation.result;
  if (!result) return null;
  if (result.counts) return result.counts;
  if (result.created !== undefined || result.failed !== undefined) {
    return { create: result.created ?? 0, update: 0, skip: 0, error: result.failed ?? 0 };
  }
  return null;
}

/** "Exportación · Datos para editar · Excel" o "Importación · Crear y actualizar · sedes.xlsx". */
export function operationSubtitle(operation: Operation): string {
  const parts: string[] = [];
  if (operation.kind === 'import') {
    parts.push('Importación');
    if (operation.params?.mode) parts.push(IMPORT_MODE_INFO[operation.params.mode].label);
    if (operation.params?.fileName) parts.push(operation.params.fileName);
  } else {
    parts.push(operation.resource === 'workbook' ? 'Copia completa' : 'Exportación');
    if (operation.resource !== 'workbook') {
      parts.push(operation.params?.layout === 'data' ? 'Datos para editar' : 'Reporte');
    }
    if (operation.format) parts.push(operation.format === 'xlsx' ? 'Excel' : 'CSV');
    const filters = Object.keys(operation.params?.filters ?? {}).length;
    if (filters > 0) parts.push(plural(filters, 'filtro', 'filtros'));
  }
  return parts.join(' · ');
}

export function fieldFormat(field: TransferField): string {
  switch (field.type) {
    case 'email':
      return 'Correo';
    case 'number':
      return field.min !== undefined ? `Número ≥ ${field.min}` : 'Número';
    case 'boolean':
      return 'Sí / No';
    case 'enum':
      return (field.options ?? []).map((o) => o.label).join(' · ');
    case 'list':
      return field.options
        ? `Lista: ${field.options.map((o) => o.label).join(', ')}`
        : 'Lista separada por comas';
    case 'date':
      return 'AAAA-MM-DD';
    default:
      return field.maxLength ? `Texto (máx. ${field.maxLength})` : 'Texto';
  }
}

/** Dispara la descarga de un archivo en el navegador. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
