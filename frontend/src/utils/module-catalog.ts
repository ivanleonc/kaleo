import type { ModuleManifest, ModuleVertical } from '@saas/shared';

/**
 * Organización del catálogo de módulos por línea de negocio.
 *
 * - `platform`: módulos core (equipo, roles, ajustes…), siempre incluidos.
 * - una sección por vertical (`energy`, `construction`, `commerce`…).
 * - `shared`: packs transversales sin vertical (terceros, catálogo, documentos).
 *
 * Lo usan el sidebar, el admin de módulos, el de planes y el editor de roles
 * para que todos muestren la misma agrupación.
 */
export type ModuleCategoryKey = 'platform' | 'shared' | Exclude<ModuleVertical, null>;

export interface ModuleCategory {
  key: ModuleCategoryKey;
  label: string;
  description: string;
  order: number;
}

const CATEGORIES: Record<ModuleCategoryKey, ModuleCategory> = {
  energy: {
    key: 'energy',
    label: 'Energía',
    description: 'Analítica de consumo y minería de datos.',
    order: 10,
  },
  construction: {
    key: 'construction',
    label: 'Construcción',
    description: 'Proyectos, APUs, presupuestos y ejecución de obra.',
    order: 20,
  },
  commerce: {
    key: 'commerce',
    label: 'Comercio',
    description: 'Punto de venta, inventario y kardex.',
    order: 30,
  },
  crm: {
    key: 'crm',
    label: 'CRM',
    description: 'Clientes, oportunidades y seguimiento comercial.',
    order: 40,
  },
  bots: {
    key: 'bots',
    label: 'Bots',
    description: 'Automatizaciones y asistentes conversacionales.',
    order: 50,
  },
  shared: {
    key: 'shared',
    label: 'Compartidos',
    description: 'Recursos que reutilizan varias líneas de negocio.',
    order: 80,
  },
  platform: {
    key: 'platform',
    label: 'Plataforma',
    description: 'Administración de la empresa. Siempre incluidos.',
    order: 90,
  },
};

export function moduleCategory(module: Pick<ModuleManifest, 'isCore' | 'vertical'>): ModuleCategory {
  if (module.isCore) return CATEGORIES.platform;
  if (module.vertical) return CATEGORIES[module.vertical];
  return CATEGORIES.shared;
}

export interface ModuleGroup<T> extends ModuleCategory {
  modules: T[];
}

/** Agrupa módulos por categoría, en orden estable (negocio → compartidos → plataforma). */
export function groupModules<T extends Pick<ModuleManifest, 'isCore' | 'vertical'>>(
  modules: T[],
): ModuleGroup<T>[] {
  const groups = new Map<ModuleCategoryKey, ModuleGroup<T>>();
  for (const module of modules) {
    const category = moduleCategory(module);
    const group = groups.get(category.key) ?? { ...category, modules: [] };
    group.modules.push(module);
    groups.set(category.key, group);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}
