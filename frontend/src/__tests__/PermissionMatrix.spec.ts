import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PermissionMatrix from '@/components/features/roles/PermissionMatrix.vue';
import type { Permission } from '@/types/role';

const analytics = { module_code: 'energy.analytics', module_name: 'Analítica', module_vertical: 'energy' as const, module_is_core: false };
const users = { module_code: 'core.users', module_name: 'Equipo', module_vertical: null, module_is_core: true };

const PERMISSIONS: Permission[] = [
  { id: 'a-r', code: 'core.analyses.read', name: 'Ver análisis', module: 'analyses', ...analytics },
  { id: 'a-c', code: 'core.analyses.create', name: 'Crear análisis', module: 'analyses', ...analytics },
  { id: 'u-r', code: 'core.users.read', name: 'Ver usuarios', module: 'users', ...users },
  { id: 'x-r', code: 'construction.projects.read', name: 'Ver proyectos', module: 'projects', available: false },
];

function mountMatrix(modelValue: string[], props: Record<string, unknown> = {}) {
  return mount(PermissionMatrix, {
    props: {
      permissions: PERMISSIONS,
      modelValue,
      'onUpdate:modelValue': () => {},
      ...props,
    },
  });
}

function lastEmitted(wrapper: ReturnType<typeof mountMatrix>): string[] {
  const events = wrapper.emitted('update:modelValue')!;
  return events[events.length - 1]![0] as string[];
}

function rowOf(wrapper: ReturnType<typeof mountMatrix>, name: string) {
  return wrapper.findAll('tbody tr').find((tr) => tr.find('th').text() === name)!;
}

describe('PermissionMatrix', () => {
  it('agrupa por línea de negocio y oculta módulos no asignados', () => {
    const wrapper = mountMatrix([]);
    expect(wrapper.findAll('.perm-group-title').map((n) => n.text())).toEqual([
      'Energía',
      'Plataforma',
    ]);
    expect(wrapper.text()).not.toContain('Ver proyectos');
  });

  it('el nivel "Completo" marca todas las acciones del módulo', async () => {
    const wrapper = mountMatrix([]);
    const full = rowOf(wrapper, 'Analítica')
      .findAll('button')
      .find((b) => b.text() === 'Completo')!;
    await full.trigger('click');

    const emitted = lastEmitted(wrapper);
    expect([...emitted].sort()).toEqual(['a-c', 'a-r']);
  });

  it('marcar Crear incluye Ver', async () => {
    const wrapper = mountMatrix([]);
    await rowOf(wrapper, 'Analítica').find('input[aria-label="Crear en Analítica"]').setValue(true);

    const emitted = lastEmitted(wrapper);
    expect([...emitted].sort()).toEqual(['a-c', 'a-r']);
  });

  it('avisa que conserva permisos de módulos no asignados', () => {
    const wrapper = mountMatrix(['x-r', 'u-r']);
    expect(wrapper.find('.perm-hidden-note').text()).toContain('1 permiso');
    expect(wrapper.find('.perm-summary').text()).toContain('1 permisos');
  });

  it('filtra módulos por búsqueda', async () => {
    const wrapper = mountMatrix([]);
    await wrapper.find('input.ui-search-input').setValue('equi');
    expect(wrapper.findAll('tbody th').map((n) => n.text())).toEqual(['Equipo']);
  });

  it('en solo lectura no permite cambios', () => {
    const wrapper = mountMatrix(['a-r'], { readonly: true });
    const inputs = wrapper.findAll('input[type="checkbox"]');
    expect(inputs.every((input) => input.attributes('disabled') !== undefined)).toBe(true);
  });
});
