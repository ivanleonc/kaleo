import { Permissions } from '@saas/shared';
import type { EnabledModule, ModuleRoute, ModuleStatus } from '@saas/shared';

export interface SidebarNavItem extends ModuleRoute {
  moduleCode: string;
  moduleName: string;
  moduleStatus: ModuleStatus;
  isCore: boolean;
}

/**
 * Entradas que solo existen en el frontend (no vienen en los manifests del
 * backend). Se anclan a un módulo existente y heredan su estado y permiso.
 */
const LOCAL_NAV_ITEMS: Array<Omit<SidebarNavItem, 'moduleName' | 'moduleStatus' | 'isCore'>> = [
  {
    path: '/mining',
    name: 'Mining',
    title: 'Minería',
    icon: 'mining',
    nav: true,
    order: 22,
    permission: Permissions.ANALYSES.READ,
    moduleCode: 'core.analyses',
  },
];

/**
 * Construye la navegación del sidebar desde los manifests que devuelve el
 * backend. Es una función pura para poder testearla sin montar el layout.
 */
export function buildSidebarNav(
  modules: EnabledModule[],
  hasPermission: (code: string) => boolean,
): SidebarNavItem[] {
  const fromManifests = modules.flatMap((module) =>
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
  );

  // Las entradas locales solo aparecen si su módulo ancla está habilitado y
  // el backend todavía no las publica en su manifest (evita duplicados).
  const local = LOCAL_NAV_ITEMS.flatMap((item) => {
    const anchor = modules.find((module) => module.code === item.moduleCode);
    if (!anchor) return [];
    if (fromManifests.some((existing) => existing.path === item.path)) return [];
    if (item.permission && !hasPermission(item.permission)) return [];
    return [
      { ...item, moduleName: anchor.name, moduleStatus: anchor.status, isCore: anchor.isCore },
    ];
  });

  return [...fromManifests, ...local].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}
