import type { TransferFilter } from '../transfer.types.js';

export const STATUS_FILTER = (activeLabel = 'Activo', inactiveLabel = 'Inactivo'): TransferFilter => ({
  key: 'status',
  label: 'Estado',
  type: 'select',
  options: [
    { value: 'active', label: activeLabel },
    { value: 'inactive', label: inactiveLabel },
  ],
});

export const SEARCH_FILTER: TransferFilter = { key: 'search', label: 'Contiene', type: 'text' };

/** Quita las claves `undefined` (al actualizar, una celda vacía conserva el valor). */
export function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Recorre un listado paginado del dominio hasta traer todo (tope de seguridad). */
export async function fetchAll<T>(
  load: (page: number, limit: number) => Promise<{ data: T[]; total: number }>,
  max = 10_000,
): Promise<T[]> {
  const limit = 100;
  const all: T[] = [];
  for (let page = 1; all.length < max; page++) {
    const { data, total } = await load(page, limit);
    all.push(...data);
    if (data.length < limit || all.length >= total) break;
  }
  return all.slice(0, max);
}
