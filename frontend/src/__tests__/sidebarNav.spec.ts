import { describe, expect, it } from 'vitest';
import type { EnabledModule } from '@saas/shared';
import { buildSidebarNav, groupSidebarNav } from '@/components/layout/sidebar-nav';

function module(overrides: Partial<EnabledModule> = {}): EnabledModule {
  return {
    code: 'core.test',
    name: 'Test',
    version: '1.0.0',
    vertical: null,
    isCore: true,
    dependsOn: [],
    permissions: [],
    routes: [],
    status: 'enabled',
    ...overrides,
  };
}

describe('buildSidebarNav', () => {
  it('filtra por nav, permiso y rutas dinámicas, y ordena por order', () => {
    const modules = [
      module({
        code: 'core.users',
        name: 'Usuarios',
        routes: [
          { path: '/members', name: 'Members', title: 'Equipo', permission: 'core.users.read', nav: true, order: 30 },
          { path: '/members/:id', name: 'MemberDetail', title: 'Detalle', nav: false },
        ],
      }),
      module({
        code: 'core.dashboard',
        name: 'Panel',
        routes: [{ path: '/dashboard', name: 'Dashboard', title: 'Panel', nav: true, order: 10 }],
      }),
      module({
        code: 'core.audit',
        name: 'Auditoría',
        routes: [{ path: '/audit', name: 'Audit', title: 'Auditoría', permission: 'core.audit.read', nav: true, order: 60 }],
      }),
      module({
        code: 'shared.documents',
        name: 'Documentos',
        isCore: false,
        status: 'read_only',
        routes: [{ path: '/documents', name: 'Documents', title: 'Documentos', permission: 'core.documents.read', nav: true, order: 75 }],
      }),
    ];

    const items = buildSidebarNav(modules, (code) => code !== 'core.audit.read');

    expect(items.map((item) => item.name)).toEqual(['Dashboard', 'Members', 'Documents']);
    expect(items.find((item) => item.name === 'Documents')).toMatchObject({
      moduleCode: 'shared.documents',
      moduleStatus: 'read_only',
      isCore: false,
    });
  });

  it('agrupa en Panel → líneas de negocio → compartidos → Administración', () => {
    const modules = [
      module({
        code: 'core.dashboard',
        routes: [{ path: '/dashboard', name: 'Dashboard', title: 'Panel', nav: true, order: 10 }],
      }),
      module({
        code: 'core.users',
        routes: [{ path: '/members', name: 'Members', title: 'Equipo', nav: true, order: 30 }],
      }),
      module({
        code: 'energy.analytics',
        name: 'Analítica',
        vertical: 'energy',
        isCore: false,
        routes: [{ path: '/analyses', name: 'Analyses', title: 'Analítica', nav: true, order: 20 }],
      }),
      module({
        code: 'energy.mining',
        name: 'Minería de datos',
        vertical: 'energy',
        isCore: false,
        routes: [{ path: '/mining', name: 'Mining', title: 'Minería', permission: 'energy.mining.read', nav: true, order: 22 }],
      }),
      module({
        code: 'shared.documents',
        isCore: false,
        routes: [{ path: '/documents', name: 'Documents', title: 'Documentos', nav: true, order: 75 }],
      }),
    ];

    const sections = groupSidebarNav(buildSidebarNav(modules, () => true), modules);

    expect(sections.map((section) => [section.label, section.items.map((item) => item.name)])).toEqual([
      ['', ['Dashboard']],
      ['Energía', ['Analyses', 'Mining']],
      ['Compartidos', ['Documents']],
      ['Administración', ['Members']],
    ]);
  });

  it('oculta Minería sin su permiso y omite secciones vacías', () => {
    const modules = [
      module({
        code: 'energy.mining',
        vertical: 'energy',
        isCore: false,
        routes: [{ path: '/mining', name: 'Mining', title: 'Minería', permission: 'energy.mining.read', nav: true, order: 22 }],
      }),
    ];

    const items = buildSidebarNav(modules, () => false);
    expect(items).toEqual([]);
    expect(groupSidebarNav(items, modules)).toEqual([]);
  });
});
