import type { EnabledModule, ModuleRoute, ModuleStatus } from '@saas/shared';
import { moduleCategory } from '@/utils/module-catalog';

export interface SidebarNavItem extends ModuleRoute {
  moduleCode: string;
  moduleName: string;
  moduleStatus: ModuleStatus;
  isCore: boolean;
}

export interface SidebarNavSection {
  key: string;
  /** Vacío para la sección de inicio (Panel), que no lleva encabezado. */
  label: string;
  items: SidebarNavItem[];
}

/** El Panel va siempre arriba y sin encabezado. */
const HOME_MODULE = 'core.dashboard';

/**
 * Construye la navegación del sidebar desde los manifests que devuelve el
 * backend. Es una función pura para poder testearla sin montar el layout.
 */
export function buildSidebarNav(
  modules: EnabledModule[],
  hasPermission: (code: string) => boolean,
): SidebarNavItem[] {
  return modules
    .flatMap((module) =>
      module.routes
        .filter((route) => route.nav === true)
        .filter((route) => !route.path.includes(':'))
        .filter((route) => !route.permission || hasPermission(route.permission))
        .map((route) => ({
          ...route,
          moduleCode: module.code,
          moduleName: module.name,
          moduleStatus: module.status,
          isCore: module.isCore,
        })),
    )
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/**
 * Agrupa los ítems en secciones: Panel → líneas de negocio (Energía,
 * Construcción…) → Compartidos → Administración (módulos core).
 */
export function groupSidebarNav(
  items: SidebarNavItem[],
  modules: EnabledModule[],
): SidebarNavSection[] {
  const byCode = new Map(modules.map((module) => [module.code, module]));
  const sections = new Map<string, SidebarNavSection & { order: number }>();

  for (const item of items) {
    let key: string;
    let label: string;
    let order: number;

    if (item.moduleCode === HOME_MODULE) {
      key = 'home';
      label = '';
      order = 0;
    } else {
      const module = byCode.get(item.moduleCode);
      const category = moduleCategory({
        isCore: item.isCore,
        vertical: module?.vertical ?? null,
      });
      key = category.key;
      label = category.key === 'platform' ? 'Administración' : category.label;
      order = category.order;
    }

    const section = sections.get(key) ?? { key, label, order, items: [] };
    section.items.push(item);
    sections.set(key, section);
  }

  return [...sections.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ key, label, items: sectionItems }) => ({ key, label, items: sectionItems }));
}
