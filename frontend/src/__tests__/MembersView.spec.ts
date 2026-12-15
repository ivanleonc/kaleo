import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import MembersView from '@/views/MembersView.vue';
import { useAuthStore } from '@/stores/auth.store';

const { mockGetMembers, mockGetRoles, mockPush, extra } = vi.hoisted(() => ({
  mockGetMembers: vi.fn(),
  mockGetRoles: vi.fn(),
  mockPush: vi.fn(),
  extra: {
    getSummary: vi.fn(),
    updateMember: vi.fn(),
    listInvitations: vi.fn(),
    resendInvitation: vi.fn(),
    getSnapshot: vi.fn(),
  },
}));

vi.mock('@/services/invitation.service', () => ({
  invitationService: {
    list: extra.listInvitations,
    resend: extra.resendInvitation,
    revoke: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('@/services/entitlement.service', () => ({
  entitlementService: { getSnapshot: extra.getSnapshot },
}));

vi.mock('@/services/member.service', () => ({
  memberService: {
    getMembers: mockGetMembers,
    getSummary: extra.getSummary,
    addMember: vi.fn(),
    updateMember: extra.updateMember,
    removeMember: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

vi.mock('@/services/role.service', () => ({
  roleService: { getRoles: mockGetRoles },
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({
    params: { companyId: 'company-1' },
    path: '/companies/company-1/members',
    query: {},
  }),
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
}));

const IVAN = {
  id: 'u-1',
  name: 'Iván Capote',
  email: 'idzivan@unimayor.edu.co',
  roles: ['Owner'],
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
};

const ROLES = [
  { id: 'role-owner', name: 'Owner', description: '', company_id: null, permissions: [] },
  { id: 'role-viewer', name: 'Viewer', description: '', company_id: null, permissions: [] },
];

const pageOf = (data: unknown[], total = data.length) => ({
  success: true,
  data,
  total,
  page: 1,
  limit: 20,
});

let wrapper: VueWrapper | null = null;

const mountView = async () => {
  wrapper = mount(MembersView, {
    global: {
      stubs: { RouterLink: RouterLinkStub },
      directives: { permission: {} },
    },
    attachTo: document.body,
  });
  await flushPromises();
  await flushPromises();
  return wrapper;
};

const filterSelects = () => wrapper!.find('.filters-bar').findAll('[role="combobox"]');
const bodyText = () => document.querySelector('tbody')?.textContent ?? '';

const chooseFilterOption = async (index: number, label: string) => {
  await filterSelects()[index]?.trigger('click');
  await nextTick();
  await nextTick();
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (item) => item.textContent?.trim() === label,
  );
  option!.click();
  await nextTick();
  await nextTick();
};

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  mockGetMembers.mockReset();
  mockGetRoles.mockReset();
  mockPush.mockClear();

  mockGetMembers.mockResolvedValue(pageOf([{ ...IVAN }]));
  Object.values(extra).forEach((fn) => fn.mockReset());
  extra.getSummary.mockRejectedValue(new Error('sin resumen'));
  extra.listInvitations.mockResolvedValue({ success: true, data: [] });
  extra.getSnapshot.mockRejectedValue(new Error('sin plan'));
  extra.updateMember.mockResolvedValue({ success: true });
  mockGetRoles.mockResolvedValue(ROLES.map((r) => ({ ...r })));

  const authStore = useAuthStore();
  authStore.user = {
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@acme.co',
    tenants: [{ id: 'company-1', name: 'Acme', slug: 'acme' }],
  } as any;
  authStore.activeTenantId = 'company-1';
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('MembersView — cadena de datos (regresión)', () => {
  it('muestra las filas cuando el fetch resuelve después del mount', async () => {
    await mountView();

    // El bug reportado: la tabla nacía congelada con [] y jamás mostraba
    // lo que traía el fetch (solo aparecía al remontar cambiando de pestaña).
    expect(mockGetMembers).toHaveBeenCalled();
    expect(bodyText()).toContain('Iván Capote');
    expect(document.querySelector('.empty-state')).toBeNull();
  });

  it('filtrar por rol pide la página 1 con el roleId y actualiza la tabla', async () => {
    await mountView();
    mockGetMembers.mockClear();
    mockGetMembers.mockResolvedValue(pageOf([], 0));

    await chooseFilterOption(0, 'Viewer');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();

    expect(mockGetMembers).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, roleId: 'role-viewer' }),
    );
    expect(document.querySelector('.empty-state')).not.toBeNull();
    expect(bodyText()).not.toContain('Iván Capote');
  });

  it('filtrar por estado envía el status al servidor', async () => {
    await mountView();
    mockGetMembers.mockClear();

    await chooseFilterOption(1, 'Inactivo');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();

    expect(mockGetMembers).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, status: 'inactive' }),
    );
  });

  it('ordenar por encabezado pide sort server-side y reordena al llegar', async () => {
    await mountView();
    mockGetMembers.mockClear();
    mockGetMembers.mockResolvedValue(
      pageOf([
        { ...IVAN, id: 'u-2', name: 'Ana', email: 'ana@acme.co' },
        { ...IVAN },
      ]),
    );

    document.querySelectorAll<HTMLButtonElement>('.ui-table-sort')[0]?.click();
    await flushPromises();

    expect(mockGetMembers).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'name', sortDir: 'asc' }),
    );
    expect(bodyText().indexOf('Ana')).toBeLessThan(bodyText().indexOf('Iván'));
  });

  it('un refetch fallido avisa en vez de dejar filas viejas en silencio', async () => {
    await mountView();
    expect(bodyText()).toContain('Iván Capote');

    mockGetMembers.mockRejectedValueOnce(new Error('Network Error'));
    await chooseFilterOption(1, 'Inactivo');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();

    // Las filas viejas siguen ahí, pero el error ya es visible.
    expect(bodyText()).toContain('Iván Capote');
    expect(document.querySelector('.ui-table-error-banner')).not.toBeNull();
  });
});

describe('MembersView — resumen, invitaciones y acceso rápido', () => {
  const SUMMARY = { total: 5, active: 4, inactive: 1, temporaryPassword: 1, neverLoggedIn: 2 };
  const SNAPSHOT = {
    plan: null,
    modules: [],
    limits: [{ moduleCode: 'core.users', featureCode: 'max_active', limitValue: 5, period: 'none', isHard: true }],
    overrides: [],
    usage: [],
    readOnly: false,
    trialEndsAt: null,
  };
  const INVITATION = {
    id: 'inv-1',
    email: 'nuevo@acme.co',
    name: 'Nuevo',
    roles: ['Viewer'],
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    expires_at: new Date(Date.now() - 86400000).toISOString(),
  };

  it('muestra contadores, cupos del plan y avisos; un contador filtra por estado', async () => {
    extra.getSummary.mockResolvedValue({ success: true, data: SUMMARY });
    extra.getSnapshot.mockResolvedValue({ success: true, data: SNAPSHOT });
    extra.listInvitations.mockResolvedValue({ success: true, data: [INVITATION] });
    await mountView();

    const summary = wrapper!.find('.members-summary');
    expect(summary.text()).toContain('4Activos');
    expect(summary.text()).toContain('1Invitaciones pendientes');
    // 4 activos + 1 invitación pendiente = 5 de 5 cupos.
    expect(summary.find('.seat-usage').text()).toContain('5 de 5');
    expect(summary.find('.seat-usage').classes()).toContain('is-full');
    expect(summary.text()).toContain('2 miembros todavía no han iniciado sesión.');

    mockGetMembers.mockClear();
    const inactive = summary.findAll('.summary-stat').find((b) => b.text().includes('Inactivos'))!;
    await inactive.trigger('click');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();

    expect(inactive.attributes('aria-pressed')).toBe('true');
    expect(mockGetMembers).toHaveBeenCalledWith(expect.objectContaining({ status: 'inactive' }));
  });

  it('marca invitaciones vencidas y permite reenviarlas', async () => {
    extra.listInvitations.mockResolvedValue({ success: true, data: [INVITATION] });
    extra.resendInvitation.mockResolvedValue({
      success: true,
      data: { email: INVITATION.email, emailSent: true },
    });
    await mountView();

    const item = wrapper!.find('.pending-item');
    expect(item.find('.pending-expiry').classes()).toContain('is-expired');
    expect(item.text()).toContain('Venció hace 1 día');

    await item.findAll('button').find((b) => b.text().includes('Reenviar'))!.trigger('click');
    await flushPromises();

    expect(extra.resendInvitation).toHaveBeenCalledWith('company-1', 'inv-1');
    expect(extra.listInvitations).toHaveBeenCalledTimes(2);
  });

  it('marca la fila propia con "Tú", sin acciones, y muestra el último acceso', async () => {
    mockGetMembers.mockResolvedValue(
      pageOf([
        { ...IVAN, id: 'admin-1', name: 'Admin' },
        { ...IVAN, last_login_at: null },
      ]),
    );
    await mountView();

    const rows = Array.from(document.querySelectorAll('tbody tr'));
    const own = rows.find((r) => r.textContent?.includes('Admin'))!;
    const other = rows.find((r) => r.textContent?.includes('Iván Capote'))!;
    expect(own.textContent).toContain('Tú');
    expect(own.querySelector('.row-actions')).toBeNull();
    expect(other.querySelector('.row-actions')).not.toBeNull();
    expect(other.textContent).toContain('Nunca ha ingresado');
  });
});
