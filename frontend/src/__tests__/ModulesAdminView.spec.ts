import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import ModulesAdminView from '@/views/ModulesAdminView.vue';

const mocks = vi.hoisted(() => ({
  getCatalog: vi.fn(),
  getAvailable: vi.fn(),
  getModules: vi.fn(),
  setModule: vi.fn(),
  getModuleConfig: vi.fn(),
  setModuleConfig: vi.fn(),
  listPlans: vi.fn(),
  getSubscription: vi.fn(),
  assignSubscription: vi.fn(),
}));

vi.mock('@/services/module.service', () => ({
  moduleService: {
    getCatalog: mocks.getCatalog,
    getAvailable: mocks.getAvailable,
    getModules: mocks.getModules,
    setModule: mocks.setModule,
    getModuleConfig: mocks.getModuleConfig,
    setModuleConfig: mocks.setModuleConfig,
  },
}));

vi.mock('@/services/plan-admin.service', () => ({
  planAdminService: {
    list: mocks.listPlans,
    getSubscription: mocks.getSubscription,
    assignSubscription: mocks.assignSubscription,
  },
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

function manifest(code: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    code,
    name,
    version: '1.0.0',
    vertical: null,
    isCore: false,
    dependsOn: [],
    permissions: [],
    routes: [],
    ...extra,
  };
}

const CORE = manifest('core.users', 'Usuarios', { isCore: true });
const ANALYTICS = manifest('energy.analytics', 'Analítica', { vertical: 'energy' });
const MINING = manifest('energy.mining', 'Minería de datos', {
  vertical: 'energy',
  dependsOn: ['energy.analytics'],
});
const PROJECTS = manifest('construction.projects', 'Proyectos', { vertical: 'construction' });

const PLANS = [
  { id: 'p-core', code: 'core', name: 'Core', isActive: true, price: 0, currencyCode: 'COP', billingInterval: 'month', trialDays: 0, limits: [], modules: ['core.users', 'energy.analytics', 'energy.mining', 'construction.projects'] },
  { id: 'p-energy', code: 'energy', name: 'Energía', isActive: true, price: 0, currencyCode: 'COP', billingInterval: 'month', trialDays: 0, limits: [], modules: ['core.users', 'energy.analytics', 'energy.mining'] },
];

function mountView() {
  return mount(ModulesAdminView, {
    global: {
      stubs: {
        AuthenticatedLayout: { template: '<div><slot /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
        teleport: true,
      },
    },
  });
}

const card = (wrapper: ReturnType<typeof mountView>, code: string) =>
  wrapper.find(`.module-card[data-module="${code}"]`);

const buttonByText = (wrapper: ReturnType<typeof mountView>, text: string) =>
  wrapper.findAll('button').find((button) => button.text().trim() === text)!;

describe('ModulesAdminView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mocks.getCatalog.mockResolvedValue({ success: true, data: [CORE, ANALYTICS, MINING, PROJECTS] });
    mocks.getAvailable.mockResolvedValue({
      success: true,
      data: [
        { ...CORE, status: 'enabled' },
        { ...ANALYTICS, status: 'enabled' },
        { ...MINING, status: 'disabled' },
      ],
    });
    mocks.getModules.mockResolvedValue({ success: true, data: [] });
    mocks.listPlans.mockResolvedValue({ success: true, data: PLANS });
    mocks.getSubscription.mockResolvedValue({
      success: true,
      data: { planCode: 'energy', planName: 'Energía', status: 'active', currentPeriodStart: '2026-01-01T00:00:00Z', currentPeriodEnd: null },
    });
    mocks.setModule.mockResolvedValue({ success: true });
    mocks.assignSubscription.mockResolvedValue({ success: true });
    mocks.getModuleConfig.mockResolvedValue({ success: true, data: {} });
    mocks.setModuleConfig.mockResolvedValue({ success: true });
  });

  it('muestra el plan actual y el estado de cada módulo por línea de negocio', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('.subscription-plan').text()).toContain('Energía');
    expect(wrapper.find('.subscription-plan').text()).toContain('Activo');

    const titles = wrapper.findAll('.module-group-title').map((node) => node.text());
    expect(titles).toEqual(['Energía', 'Construcción', 'Plataforma']);

    expect(card(wrapper, 'energy.mining').text()).toContain('Requiere: Analítica');
    expect(card(wrapper, 'energy.mining').text()).toContain('Desactivado');
    expect(card(wrapper, 'construction.projects').text()).toContain('Fuera del plan');
    expect(card(wrapper, 'construction.projects').text()).toContain('Incluido en: Core');
    expect(card(wrapper, 'core.users').text()).toContain('Siempre incluido');
  });

  it('activa un módulo incluido en el plan y refresca el sidebar', async () => {
    const wrapper = mountView();
    await flushPromises();

    await card(wrapper, 'energy.mining').find('input[role="switch"]').setValue(true);
    await flushPromises();

    expect(mocks.setModule).toHaveBeenCalledWith('energy.mining', true);
    expect(mocks.getModules).toHaveBeenCalled();
  });

  it('un módulo fuera del plan no tiene interruptor, sino "Cambiar plan"', async () => {
    const wrapper = mountView();
    await flushPromises();

    const projects = card(wrapper, 'construction.projects');
    expect(projects.find('input[role="switch"]').exists()).toBe(false);
    expect(projects.text()).toContain('Cambiar plan');
  });

  it('al desactivar pide confirmación y desactiva primero los que dependen', async () => {
    mocks.getAvailable.mockResolvedValue({
      success: true,
      data: [
        { ...CORE, status: 'enabled' },
        { ...ANALYTICS, status: 'enabled' },
        { ...MINING, status: 'enabled' },
      ],
    });
    const wrapper = mountView();
    await flushPromises();

    await card(wrapper, 'energy.analytics').find('input[role="switch"]').setValue(false);
    await flushPromises();
    expect(mocks.setModule).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('También se desactivará Minería de datos');

    await buttonByText(wrapper, 'Desactivar').trigger('click');
    await flushPromises();

    expect(mocks.setModule.mock.calls).toEqual([
      ['energy.mining', false],
      ['energy.analytics', false],
    ]);
  });

  it('filtra por estado', async () => {
    const wrapper = mountView();
    await flushPromises();

    const outOfPlan = wrapper.findAll('.filter-tab').find((tab) => tab.text().startsWith('Fuera del plan'))!;
    await outOfPlan.trigger('click');

    expect(wrapper.findAll('.module-card').map((node) => node.attributes('data-module'))).toEqual([
      'construction.projects',
    ]);
  });

  it('compara planes y asigna el elegido', async () => {
    const wrapper = mountView();
    await flushPromises();

    await buttonByText(wrapper, 'Cambiar plan').trigger('click');
    await flushPromises();

    await wrapper.find('input[type="radio"][value="core"]').setValue(true);
    expect(wrapper.find('.plan-diff').text()).toContain('Gana: Proyectos');

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(mocks.assignSubscription).toHaveBeenCalledWith('company-1', {
      planCode: 'core',
      status: 'active',
    });
  });

  it('muestra el error del backend al fallar la activación', async () => {
    mocks.setModule.mockRejectedValueOnce({
      response: { data: { message: 'El módulo requiere "energy.analytics" habilitado primero' } },
    });
    const wrapper = mountView();
    await flushPromises();

    await card(wrapper, 'energy.mining').find('input[role="switch"]').setValue(true);
    await flushPromises();

    expect(wrapper.text()).toContain('El módulo requiere');
  });
});
