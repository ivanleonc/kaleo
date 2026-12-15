import { describe, expect, it } from 'vitest';
import type { Permission } from '@/types/role';
import {
  applyRowLevel,
  buildMatrixRows,
  permissionAction,
  rowHasWrite,
  rowLevel,
  summarizeRole,
  togglePermission,
} from '@/utils/permission-matrix';

function perm(id: string, code: string, extra: Partial<Permission> = {}): Permission {
  return { id, code, name: code, module: code.split('.')[1] ?? 'x', ...extra };
}

const analytics = { module_code: 'energy.analytics', module_name: 'Analítica', module_vertical: 'energy' as const, module_is_core: false };
const projects = { module_code: 'construction.projects', module_name: 'Proyectos', module_vertical: 'construction' as const, module_is_core: false };
const audit = { module_code: 'core.audit', module_name: 'Auditoría', module_vertical: null, module_is_core: true };

const CATALOG: Permission[] = [
  perm('a-r', 'core.analyses.read', analytics),
  perm('a-c', 'core.analyses.create', analytics),
  perm('a-u', 'core.analyses.update', analytics),
  perm('a-d', 'core.analyses.delete', analytics),
  perm('p-r', 'construction.projects.read', projects),
  perm('p-c', 'construction.projects.create', projects),
  perm('p-b', 'construction.projects.budget_read', projects),
  perm('p-s', 'construction.projects.share', projects),
  perm('au-r', 'core.audit.read', audit),
  perm('x-r', 'construction.execution.read', { module_code: 'construction.execution', module_name: 'Ejecución', available: false }),
];

describe('permission-matrix', () => {
  const rows = buildMatrixRows(CATALOG);
  const row = (key: string) => rows.find((r) => r.key === key)!;

  it('extrae la acción del código, también en códigos legacy', () => {
    expect(permissionAction('core.users.read')).toBe('read');
    expect(permissionAction('construction.projects.budget_read')).toBe('budget_read');
    expect(permissionAction('analyses:create')).toBe('create');
  });

  it('agrupa por módulo, excluye los no disponibles y ordena por línea de negocio', () => {
    expect(rows.map((r) => r.name)).toEqual(['Analítica', 'Proyectos', 'Auditoría']);
    expect(Object.keys(row('construction.projects').crud)).toEqual(['read', 'create']);
    expect(row('construction.projects').extras.map((p) => p.id)).toEqual(['p-b', 'p-s']);
  });

  it('calcula el nivel de cada fila', () => {
    const analyticsRow = row('energy.analytics');
    expect(rowLevel(analyticsRow, new Set())).toBe('none');
    expect(rowLevel(analyticsRow, new Set(['a-r']))).toBe('read');
    expect(rowLevel(analyticsRow, new Set(['a-r', 'a-c', 'a-u', 'a-d']))).toBe('full');
    expect(rowLevel(analyticsRow, new Set(['a-r', 'a-c']))).toBe('custom');
    // "Solo ver" incluye las lecturas extra como budget_read.
    expect(rowLevel(row('construction.projects'), new Set(['p-r', 'p-b']))).toBe('read');
  });

  it('aplica niveles sin tocar otros módulos', () => {
    const start = new Set(['au-r', 'a-c']);
    expect([...applyRowLevel(row('energy.analytics'), 'read', start)].sort()).toEqual(['a-r', 'au-r']);
    expect(applyRowLevel(row('energy.analytics'), 'full', start).size).toBe(5);
    expect([...applyRowLevel(row('energy.analytics'), 'none', start)]).toEqual(['au-r']);
  });

  it('mantiene la coherencia entre ver y escribir', () => {
    const analyticsRow = row('energy.analytics');
    const withCreate = togglePermission(analyticsRow, analyticsRow.crud.create!, true, new Set());
    expect([...withCreate].sort()).toEqual(['a-c', 'a-r']);

    const withoutRead = togglePermission(analyticsRow, analyticsRow.crud.read!, false, withCreate);
    expect(withoutRead.size).toBe(0);
  });

  it('distingue módulos de solo lectura y resume el rol', () => {
    expect(rowHasWrite(row('core.audit'))).toBe(false);
    expect(rowHasWrite(row('energy.analytics'))).toBe(true);

    const summary = summarizeRole(rows, new Set(['a-r', 'a-c', 'au-r']));
    expect(summary).toEqual([
      { key: 'energy.analytics', name: 'Analítica', level: 'custom', selected: 2, total: 4 },
      // Auditoría solo tiene lectura: tenerla completa se muestra como "Solo ver".
      { key: 'core.audit', name: 'Auditoría', level: 'read', selected: 1, total: 1 },
    ]);
  });
});
