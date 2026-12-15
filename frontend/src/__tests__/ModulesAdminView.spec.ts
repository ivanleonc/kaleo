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
  { id: 'p-core', code: 'core', name: 'Core', isActive: true, modules: ['core.users', 'energy.analytics', 'energy.mining', 'construction.projects'] },
  { id: 'p-energy', code: 'energy', name: 'Energía', isActive: true, modules: ['core.users', 'energy.analytics', 'energy.mining'] },
];

function mountView() {
  return mount(ModulesAdminView, {
    global: {
      stubs: {
        AuthenticatedLayout: { template: '<div><slot /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
        UiSelect: {
          props: ['modelValue', 'options'],
          emits: ['update:modelValue'],
          template:
            '<select class="plan-select" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>',
        },
      },
    },
  });
}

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
      data: { planCode: 'energy', planName: 'Energía', status: 'active' },
    });
    mocks.setModule.mockResolvedValue({ success: true });
    mocks.assignSubscription.mockResolvedValue({ success: true });
    mocks.getModuleConfig.mockResolvedValue({ success: true, data: {} });
    mocks.setModuleConfig.mockResolvedValue({ success: true });
  });

  it('agrupa por línea de negocio y muestra el estado de cada módulo', async () => {
    const wrapper = mountView();
    await flushPromises();

    const titles = wrapper.findAll('.module-group-title').map((node) => node.text());
    expect(titles).toEqual(['Energía', 'Construcción', 'Plataforma']);

    const text = wrapper.text();
    expect(text).toContain('Requiere: Analítica');
    expect(text).toContain('Desactivado');
    expect(text).toContain('No incluido');
    expect(text).toContain('Siempre incluido');
  });

  it('activa un módulo incluido en el plan y refresca el sidebar', async () => {
    const wrapper = mountView();
    await flushPromises();

    const miningCard = wrapper
      .findAll('.module-card')
      .find((card) => card.text().includes('energy.mining'))!;
    await miningCard.find('input[role="switch"]').setValue(true);
    await flushPromises();

    expect(mocks.setModule).toHaveBeenCalledWith('energy.mining', true);
    expect(mocks.getModules).toHaveBeenCalled();
  });

  it('no permite activar un módulo fuera del plan', async () => {
    const wrapper = mountView();
    await flushPromises();

    const projectsCard = wrapper
      .findAll('.module-card')
      .find((card) => card.text().includes('construction.projects'))!;
    expect(projectsCard.find('input[role="switch"]').attributes('disabled')).toBeDefined();
  });

  it('previsualiza y asigna un plan distinto', async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.find('select.plan-select').setValue('core');
    expect(wrapper.find('.plan-diff').text()).toContain('Se habilitan: Proyectos');

    const button = wrapper.findAll('button').find((b) => b.text() === 'Cambiar plan')!;
    await button.trigger('click');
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

    const miningCard = wrapper
      .findAll('.module-card')
      .find((card) => card.text().includes('energy.mining'))!;
    await miningCard.find('input[role="switch"]').setValue(true);
    await flushPromises();

    expect(wrapper.text()).toContain('El módulo requiere');
  });
});
