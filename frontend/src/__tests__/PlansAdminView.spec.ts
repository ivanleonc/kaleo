import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import PlansAdminView from '@/views/PlansAdminView.vue';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setModules: vi.fn(),
  setLimits: vi.fn(),
  getCatalog: vi.fn(),
}));

vi.mock('@/services/plan-admin.service', () => ({
  planAdminService: {
    list: mocks.list,
    create: mocks.create,
    update: mocks.update,
    setModules: mocks.setModules,
    setLimits: mocks.setLimits,
  },
}));

vi.mock('@/services/module.service', () => ({
  moduleService: { getCatalog: mocks.getCatalog },
}));

vi.mock('@/composables/useCompanyPath', async () => {
  const { computed } = await import('vue');
  return {
    useCompanyPath: () => ({
      companyId: computed(() => 'company-1'),
      company: computed(() => ({ id: 'company-1', name: 'RLH Enterprise' })),
      companyPath: (path: string) => `/companies/rlh${path}`,
    }),
  };
});

vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const manifest = (code: string, name: string, extra: Record<string, unknown> = {}) => ({
  code,
  name,
  version: '1.0.0',
  vertical: null,
  isCore: false,
  dependsOn: [],
  permissions: [],
  routes: [],
  ...extra,
});

const CATALOG = [
  manifest('core.users', 'Usuarios', { isCore: true }),
  manifest('energy.analytics', 'Analítica', { vertical: 'energy' }),
  manifest('energy.mining', 'Minería de datos', { vertical: 'energy', dependsOn: ['energy.analytics'] }),
];

const ENERGY = {
  id: 'p-energy',
  code: 'energy',
  name: 'Energía',
  isActive: true,
  price: 150000,
  currencyCode: 'COP',
  billingInterval: 'month',
  trialDays: 14,
  companiesCount: 1,
  modules: ['core.users', 'energy.analytics', 'energy.mining'],
  limits: [
    { moduleCode: 'energy.analytics', featureCode: 'create', limitValue: 50, period: 'month', isHard: true, limitKind: 'usage' },
  ],
  createdAt: '2026-01-01T00:00:00Z',
};

function mountView() {
  return mount(PlansAdminView, {
    global: {
      stubs: {
        AuthenticatedLayout: { template: '<div><slot /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
        teleport: true,
      },
    },
  });
}

describe('PlansAdminView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ success: true, data: [ENERGY] });
    mocks.getCatalog.mockResolvedValue({ success: true, data: CATALOG });
    mocks.create.mockResolvedValue({ success: true, data: ENERGY });
  });

  it('muestra cada plan en lenguaje claro', async () => {
    const wrapper = mountView();
    await flushPromises();
    const text = wrapper.find('.plan-card').text();

    expect(text).toMatch(/150\.000 \/ mes/);
    expect(text).toContain('14 días de prueba');
    expect(text).toContain('1 empresa lo usa');
    expect(text).toContain('Minería de datos');
    expect(text).toContain('Analítica · Registros creados: hasta 50 por mes (bloquea al llegar)');
  });

  it('crea un plan con código automático, módulos y dependencias en un solo paso', async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.findAll('button').find((b) => b.text().includes('Nuevo plan'))!.trigger('click');
    await flushPromises();

    await wrapper.find('#plan-editor-panel-info input').setValue('Minería Básica');
    await wrapper.find('#plan-editor-tab-modules').trigger('click');
    const mining = wrapper
      .findAll('.module-option')
      .find((option) => option.text().includes('Minería de datos'))!;
    await mining.find('input').setValue(true);
    expect(wrapper.find('.cascade-notice').text()).toContain('También se agregó Analítica');

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'mineria_basica',
        name: 'Minería Básica',
        modules: expect.arrayContaining(['energy.mining', 'energy.analytics']),
        limits: [],
      }),
    );
  });

  it('no envía límites inválidos y lleva a la pestaña de límites', async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.findAll('button').find((b) => b.text().includes('Editar plan'))!.trigger('click');
    await flushPromises();
    await wrapper.find('#plan-editor-tab-limits').trigger('click');
    await wrapper.find('#plan-editor-panel-limits input[type="number"]').setValue('-5');

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Escribe un número entero');
  });
});
