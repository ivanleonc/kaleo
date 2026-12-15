import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import RoleAccessPreview from '@/components/features/roles/RoleAccessPreview.vue';
import type { Permission, Role } from '@/types/role';

const analytics = { module_code: 'energy.analytics', module_name: 'Analítica', module_vertical: 'energy' as const, module_is_core: false };
const mining = { module_code: 'energy.mining', module_name: 'Minería de datos', module_vertical: 'energy' as const, module_is_core: false };

const PERMISSIONS: Permission[] = [
  { id: 'a-r', code: 'core.analyses.read', name: 'Ver', module: 'analyses', ...analytics },
  { id: 'a-c', code: 'core.analyses.create', name: 'Crear', module: 'analyses', ...analytics },
  { id: 'm-r', code: 'energy.mining.read', name: 'Ver minería', module: 'mining', ...mining },
];

const role = (id: string, name: string, permissionIds: string[]): Role => ({
  id,
  name,
  company_id: 'c-1',
  permissions: PERMISSIONS.filter((p) => permissionIds.includes(p.id)),
});

const ROLES: Role[] = [
  role('viewer', 'Lector', ['a-r', 'm-r']),
  role('analyst', 'Analista', ['a-r', 'a-c']),
  { ...role('owner', 'Owner', []), company_id: null, is_system: true },
];

function mountPreview(props: { roleIds: string[]; previousRoleIds?: string[] }) {
  return mount(RoleAccessPreview, { props: { roles: ROLES, permissions: PERMISSIONS, ...props } });
}

describe('RoleAccessPreview', () => {
  it('suma el acceso de todos los roles elegidos por módulo', () => {
    const wrapper = mountPreview({ roleIds: ['viewer', 'analyst'] });
    const items = wrapper.findAll('.preview-item').map((li) => li.text());
    expect(items).toEqual(['AnalíticaCompleto', 'Minería de datosSolo ver']);
  });

  it('avisa cuando no hay roles y cuando es Owner', () => {
    expect(mountPreview({ roleIds: [] }).text()).toContain('no tendrá acceso');
    expect(mountPreview({ roleIds: ['owner'] }).text()).toContain('Acceso total');
  });

  it('al editar marca lo que gana, pierde o cambia', () => {
    const wrapper = mountPreview({ roleIds: ['analyst'], previousRoleIds: ['viewer'] });
    const analyticsRow = wrapper.findAll('.preview-item').find((li) => li.text().includes('Analítica'))!;
    const miningRow = wrapper.findAll('.preview-item').find((li) => li.text().includes('Minería'))!;

    expect(analyticsRow.classes()).toContain('change-changed');
    expect(analyticsRow.text()).toContain('Solo ver');
    expect(analyticsRow.text()).toContain('Completo');
    expect(miningRow.classes()).toContain('change-removed');
    expect(miningRow.text()).toContain('Sin acceso');
  });
});
