import type { ModuleVertical } from '@saas/shared';
import type { Permission } from '@/types/role';
import { moduleCategory } from '@/utils/module-catalog';

/**
 * Modelo de la matriz de permisos: una fila por módulo, columnas CRUD y
 * acciones extra. Funciones puras para que la UI solo pinte.
 */

export type CrudAction = 'read' | 'create' | 'update' | 'delete';
export type AccessLevel = 'none' | 'read' | 'full' | 'custom';

export const CRUD_ACTIONS: { action: CrudAction; label: string }[] = [
  { action: 'read', label: 'Ver' },
  { action: 'create', label: 'Crear' },
  { action: 'update', label: 'Editar' },
  { action: 'delete', label: 'Eliminar' },
];

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  none: 'Sin acceso',
  read: 'Solo ver',
  full: 'Completo',
  custom: 'Personalizado',
};

export interface MatrixRow {
  /** `module_code` del permiso, o `other:<module>` si ningún módulo lo declara. */
  key: string;
  name: string;
  isCore: boolean;
  vertical: ModuleVertical;
  crud: Partial<Record<CrudAction, Permission>>;
  /** Acciones fuera del CRUD (aprobar, ejecutar, compartir, ver presupuesto…). */
  extras: Permission[];
  all: Permission[];
}

/** Nombres para permisos sin módulo en el registry (códigos legacy). */
const FALLBACK_MODULE_NAMES: Record<string, string> = {
  users: 'Equipo',
  roles: 'Roles',
  company: 'Empresa',
  branches: 'Sedes',
  audit: 'Auditoría',
  analyses: 'Analítica',
  ai: 'Asistente IA',
};

/** Acción de un código: último segmento (`core.users.read` → `read`). */
export function permissionAction(code: string): string {
  const parts = code.split(/[.:]/);
  return parts[parts.length - 1] ?? code;
}

/** Permisos de solo lectura: `read` y variantes como `budget_read`. */
export function isReadPermission(permission: Pick<Permission, 'code'>): boolean {
  const action = permissionAction(permission.code);
  return action === 'read' || action.endsWith('_read');
}

function isCrud(action: string): action is CrudAction {
  return action === 'read' || action === 'create' || action === 'update' || action === 'delete';
}

/**
 * Agrupa los permisos disponibles en filas por módulo, ordenadas por línea de
 * negocio (Energía, Construcción…, Compartidos, Plataforma) y nombre.
 */
export function buildMatrixRows(permissions: Permission[]): MatrixRow[] {
  const rows = new Map<string, MatrixRow>();

  for (const permission of permissions) {
    if (permission.available === false) continue;

    const key = permission.module_code ?? `other:${permission.module}`;
    const row =
      rows.get(key) ??
      ({
        key,
        name:
          permission.module_name ??
          FALLBACK_MODULE_NAMES[permission.module] ??
          permission.module,
        isCore: permission.module_is_core ?? true,
        vertical: permission.module_vertical ?? null,
        crud: {},
        extras: [],
        all: [],
      } satisfies MatrixRow);

    const action = permissionAction(permission.code);
    if (isCrud(action) && !row.crud[action]) row.crud[action] = permission;
    else row.extras.push(permission);
    row.all.push(permission);
    rows.set(key, row);
  }

  return [...rows.values()].sort((a, b) => {
    const order = moduleCategory(a).order - moduleCategory(b).order;
    return order !== 0 ? order : a.name.localeCompare(b.name, 'es');
  });
}

/** ¿La fila tiene algo más que lectura? Si no, "Solo ver" y "Completo" son lo mismo. */
export function rowHasWrite(row: MatrixRow): boolean {
  return row.all.some((permission) => !isReadPermission(permission));
}

/** Nivel de acceso de una fila según los permisos seleccionados. */
export function rowLevel(row: MatrixRow, selected: ReadonlySet<string>): AccessLevel {
  const chosen = row.all.filter((permission) => selected.has(permission.id));
  if (chosen.length === 0) return 'none';
  if (chosen.length === row.all.length) return 'full';

  const reads = row.all.filter(isReadPermission);
  const onlyReads =
    chosen.length === reads.length && chosen.every((permission) => isReadPermission(permission));
  return onlyReads ? 'read' : 'custom';
}

/** Aplica un nivel a la fila y devuelve la nueva selección (inmutable). */
export function applyRowLevel(
  row: MatrixRow,
  level: Exclude<AccessLevel, 'custom'>,
  selected: ReadonlySet<string>,
): Set<string> {
  const next = new Set(selected);
  for (const permission of row.all) next.delete(permission.id);

  const toAdd =
    level === 'full' ? row.all : level === 'read' ? row.all.filter(isReadPermission) : [];
  for (const permission of toAdd) next.add(permission.id);
  return next;
}

/**
 * Marca o desmarca un permiso respetando la coherencia de la fila:
 * - cualquier acción de escritura necesita "Ver" del módulo;
 * - quitar "Ver" deja el módulo sin acceso.
 */
export function togglePermission(
  row: MatrixRow,
  permission: Permission,
  checked: boolean,
  selected: ReadonlySet<string>,
): Set<string> {
  const next = new Set(selected);
  const read = row.crud.read;

  if (checked) {
    next.add(permission.id);
    if (read && !isReadPermission(permission)) next.add(read.id);
  } else if (read && permission.id === read.id) {
    for (const item of row.all) next.delete(item.id);
  } else {
    next.delete(permission.id);
  }
  return next;
}

export interface RoleModuleSummary {
  key: string;
  name: string;
  level: AccessLevel;
  selected: number;
  total: number;
}

/** Resumen por módulo (solo los que tienen acceso) para la tarjeta del rol. */
export function summarizeRole(
  rows: MatrixRow[],
  selected: ReadonlySet<string>,
): RoleModuleSummary[] {
  return rows.flatMap((row) => {
    const level = rowLevel(row, selected);
    if (level === 'none') return [];
    return [
      {
        key: row.key,
        name: row.name,
        // En módulos de solo lectura, tener todo es "Solo ver".
        level: level === 'full' && !rowHasWrite(row) ? 'read' : level,
        selected: row.all.filter((permission) => selected.has(permission.id)).length,
        total: row.all.length,
      },
    ];
  });
}
