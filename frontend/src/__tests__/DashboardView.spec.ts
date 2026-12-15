import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import DashboardView from '@/views/DashboardView.vue';
import { useAuthStore } from '@/stores/auth.store';
import { useModulesStore } from '@/stores/modules.store';

const mocks = vi.hoisted(() => ({
  getMembers: vi.fn(),
  getRoles: vi.fn(),
  getBranches: vi.fn(),
  getCompany: vi.fn(),
  getSnapshot: vi.fn(),
  listInvitations: vi.fn(),
  getLogs: vi.fn(),
  push: vi.fn(),
}));

vi.mock('@/services/member.service', () => ({ memberService: { getMembers: mocks.getMembers } }));
vi.mock('@/services/role.service', () => ({ roleService: { getRoles: mocks.getRoles } }));
vi.mock('@/services/branch.service', () => ({ branchService: { getBranches: mocks.getBranches } }));
vi.mock('@/services/company.service', () => ({ companyService: { getCompany: mocks.getCompany } }));
vi.mock('@/services/entitlement.service', () => ({ entitlementService: { getSnapshot: mocks.getSnapshot } }));
vi.mock('@/services/invitation.service', () => ({ invitationService: { list: mocks.listInvitations } }));
vi.mock('@/services/audit.service', () => ({ auditService: { getLogs: mocks.getLogs } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/composables/useCompanyPath', async () => {
  const { computed } = await import('vue');
  return {
    useCompanyPath: () => ({
      companyId: computed(() => 'c-1'),
      company: computed(() => ({ id: 'c-1', name: 'RLH Enterprise' })),
      companyPath: (path: string) => `/companies/rlh${path}`,
    }),
  };
});

const ALL_PERMISSIONS = [
  'core.users.read', 'core.users.create', 'core.roles.read', 'core.roles.create',
  'core.branches.read', 'core.branches.create', 'core.company.read', 'core.company.update', 'core.audit.read',
];

function setup(permissions = ALL_PERMISSIONS) {
  setActivePinia(createPinia());
  const auth = useAuthStore();
  auth.user = {
    id: 'u-1', email: 'ana@rlh.com', name: 'Ana María', must_change_password: false,
    email_verified: true, password_expired: false, roles: ['Owner'], permissions,
    tenants: [{ id: 'c-1', name: 'RLH Enterprise', tax_id: null, slug: 'rlh', roles: ['Owner'] }],
  };
  auth.activeTenantId = 'c-1';
  auth.hasPermission = ((code: string) => permissions.includes(code)) as any;
  const modules = useModulesStore();
  modules.modules = [
    {
      code: 'energy.analytics', name: 'Analítica', version: '1', vertical: 'energy', isCore: false,
      dependsOn: [], permissions: [], status: 'enabled',
      routes: [{ path: '/analyses', name: 'Analyses', title: 'Análisis', nav: true, icon: 'chart' }],
    },
  ] as any;
}

function mountView() {
  return mount(DashboardView, {
    global: {
      stubs: { RouterLink: RouterLinkStub, AuthenticatedLayout: { template: '<div><slot /></div>' } },
      directives: { permission: {} },
    },
  });
}

describe('DashboardView', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.getMembers.mockImplementation(async (params: { status?: string }) => ({
      data: [], total: params.status === 'active' ? 1 : 1,
    }));
    mocks.getRoles.mockResolvedValue([
      { id: 'r-1', name: 'Owner', company_id: null, is_system: true, permissions: [] },
    ]);
    mocks.getBranches.mockResolvedValue({ data: [], total: 0 });
    mocks.getCompany.mockResolvedValue({ data: { id: 'c-1', name: 'RLH Enterprise', tax_id: null } });
    mocks.listInvitations.mockResolvedValue({ data: [] });
    mocks.getSnapshot.mockResolvedValue({
      data: {
        plan: { id: 'p', code: 'energy', name: 'Energía', status: 'active', currentPeriodStart: '2026-01-01', currentPeriodEnd: null },
        modules: ['energy.analytics'],
        limits: [{ moduleCode: 'energy.analytics', featureCode: 'create', limitValue: 10, period: 'month', isHard: true }],
        overrides: [],
        usage: [{ moduleCode: 'energy.analytics', featureCode: 'create', periodStart: '', used: 10 }],
        readOnly: false,
        trialEndsAt: null,
      },
    });
    mocks.getLogs.mockResolvedValue({
      data: [
        { id: 'l-1', action: 'GET /api/roles', entity_type: 'Role', entity_id: '', created_at: new Date().toISOString(), user_name: 'Ana' },
        { id: 'l-2', action: 'POST /api/roles', entity_type: 'Role', entity_id: '', created_at: new Date().toISOString(), user_name: 'Ana' },
      ],
    });
  });

  afterEach(() => vi.clearAllMocks());

  it('saluda por nombre y muestra empresa, rol y plan', async () => {
    setup();
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('.welcome-title').text()).toMatch(/^(Buenos días|Buenas tardes|Buenas noches), Ana$/);
    const company = wrapper.find('.welcome-company').text();
    expect(company).toContain('RLH Enterprise');
    expect(company).toContain('Owner');
    expect(company).toContain('Energía');
  });

  it('muestra primeros pasos pendientes y permite ocultarlos', async () => {
    setup();
    const wrapper = mountView();
    await flushPromises();

    const card = wrapper.find('.getting-started');
    expect(card.text()).toContain('Invita a tu equipo');
    expect(card.text()).toContain('1 de 5 listos');

    await card.findAll('button').find((b) => b.text() === 'Ocultar')!.trigger('click');
    expect(wrapper.find('.getting-started').exists()).toBe(false);
    expect(localStorage.getItem('kaleo:getting-started-hidden:c-1')).toBe('1');
    expect(wrapper.text()).toContain('Primeros pasos (4)');
  });

  it('avisa al llegar al límite y muestra accesos y actividad', async () => {
    setup();
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('Llegaste al límite de Registros creados (Analítica)');
    expect(wrapper.find('.shortcut').text()).toContain('Análisis');
    const activity = wrapper.find('.activity-card').text();
    expect(activity).toContain('Rol creado');
    expect(activity).not.toContain('Roles consultados');
  });

  it('sin permisos de administración no pide datos que no puede ver', async () => {
    setup([]);
    const wrapper = mountView();
    await flushPromises();

    expect(mocks.getMembers).not.toHaveBeenCalled();
    expect(mocks.getLogs).not.toHaveBeenCalled();
    expect(wrapper.find('.activity-card').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Invitar miembro');
  });
});
