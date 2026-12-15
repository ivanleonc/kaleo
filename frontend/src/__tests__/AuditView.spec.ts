import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import AuditView from '@/views/AuditView.vue';
import { useAuthStore } from '@/stores/auth.store';

const mocks = vi.hoisted(() => ({
  getLogs: vi.fn(),
  getSummary: vi.fn(),
  exportLogs: vi.fn(),
  getMembers: vi.fn(),
  getRoles: vi.fn(),
  getBranches: vi.fn(),
  replace: vi.fn(),
  query: {} as Record<string, string>,
}));

vi.mock('@/services/audit.service', () => ({
  auditService: {
    getLogs: mocks.getLogs,
    getSummary: mocks.getSummary,
    exportLogs: mocks.exportLogs,
    getEntityTypes: vi.fn(),
  },
}));
vi.mock('@/services/member.service', () => ({ memberService: { getMembers: mocks.getMembers } }));
vi.mock('@/services/role.service', () => ({ roleService: { getRoles: mocks.getRoles } }));
vi.mock('@/services/branch.service', () => ({ branchService: { getBranches: mocks.getBranches } }));
vi.mock('vue-router', () => ({
  useRoute: () => ({
    params: { companyId: 'company-1' },
    path: '/companies/company-1/audit',
    query: mocks.query,
  }),
  useRouter: () => ({ push: vi.fn(), replace: mocks.replace }),
}));

const ROLE_ID = '22222222-2222-4222-8222-222222222222';
const now = Date.now();
const LOGS = [
  {
    id: 'l-1',
    action: 'PATCH /api/companies/users/:id',
    entity_type: 'Member',
    entity_id: 'm-1',
    created_at: new Date(now - 60_000).toISOString(),
    user_id: 'admin-1',
    user_name: 'Admin',
    category: 'team',
    old_values: { name: 'Pedro', roleIds: [] },
    new_values: { name: 'Pedro', roleIds: [ROLE_ID] },
    response_status: 200,
    ip_address: '10.0.0.1',
  },
  {
    id: 'l-2',
    action: 'POST /api/roles',
    entity_type: 'Role',
    entity_id: 'r-1',
    created_at: new Date(now - 3 * 86_400_000).toISOString(),
    user_id: 'admin-1',
    user_name: 'Admin',
    category: 'roles',
    new_values: { name: 'Analista' },
  },
];

let wrapper: VueWrapper | null = null;

const mountView = async () => {
  wrapper = mount(AuditView, {
    global: {
      stubs: { RouterLink: RouterLinkStub, AuthenticatedLayout: { template: '<div><slot /></div>' } },
      directives: { permission: {} },
    },
    attachTo: document.body,
  });
  await flushPromises();
  await flushPromises();
  return wrapper;
};

const lastLogsCall = () => {
  const calls = mocks.getLogs.mock.calls;
  return calls[calls.length - 1]?.[0] as Record<string, unknown>;
};
const settle = async () => {
  await vi.advanceTimersByTimeAsync(400);
  await flushPromises();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  setActivePinia(createPinia());
  Object.values(mocks).forEach((m) => typeof m === 'function' && (m as any).mockReset());
  mocks.query = {};
  mocks.getLogs.mockResolvedValue({ success: true, data: LOGS.map((l) => ({ ...l })), hasNext: false, nextCursor: null });
  mocks.getSummary.mockResolvedValue({ success: true, data: { days: 7, changes: 12, people: 3, failed: 2 } });
  mocks.getMembers.mockResolvedValue({ data: [{ id: 'admin-1', name: 'Admin', email: 'admin@acme.co' }] });
  mocks.getRoles.mockResolvedValue([{ id: ROLE_ID, name: 'Analista' }]);
  mocks.getBranches.mockResolvedValue({ data: [] });
  mocks.exportLogs.mockResolvedValue({ blob: new Blob(['x']), filename: 'auditoria.csv' });

  const auth = useAuthStore();
  auth.user = {
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@acme.co',
    permissions: ['core.users.read', 'core.roles.read', 'core.branches.read', 'core.audit.read'],
    tenants: [{ id: 'company-1', name: 'Acme', slug: 'acme' }],
  } as any;
  auth.activeTenantId = 'company-1';
  auth.hasPermission = (() => true) as any;
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('AuditView', () => {
  it('pide solo cambios por defecto y muestra frases agrupadas por día', async () => {
    await mountView();

    expect(lastLogsCall()).toMatchObject({ kind: 'changes' });
    const days = wrapper!.findAll('.audit-day-title').map((h) => h.text());
    expect(days[0]).toBe('Hoy');
    expect(days).toHaveLength(2);

    const rows = wrapper!.findAll('.audit-row-sentence').map((r) => r.text());
    expect(rows[0]).toBe('Admin cambió los roles de Pedro');
    expect(rows[1]).toBe('Admin creó el rol Analista');
    // Lo técnico no está a la vista.
    expect(wrapper!.text()).not.toContain('PATCH');
  });

  it('al expandir muestra los cambios con nombres y deja lo técnico colapsado', async () => {
    await mountView();
    await wrapper!.find('.audit-row-main').trigger('click');

    const detail = wrapper!.find('.audit-row-detail');
    expect(detail.find('.audit-change').text()).toContain('Roles');
    expect(detail.find('.list-added').text()).toBe('+ Analista');
    const tech = detail.find('details.audit-tech');
    expect(tech.attributes('open')).toBeUndefined();
    expect(tech.text()).toContain('PATCH /api/companies/users/:id');
  });

  it('las áreas, "Incluir consultas" y los intentos fallidos cambian la consulta', async () => {
    await mountView();

    await wrapper!.findAll('.category-chip').find((c) => c.text() === 'Roles y permisos')!.trigger('click');
    await settle();
    expect(lastLogsCall()).toMatchObject({ category: 'roles', kind: 'changes' });

    await wrapper!.find('.include-reads input').setValue(true);
    await settle();
    expect(lastLogsCall()).toMatchObject({ kind: 'all' });

    await wrapper!.find('.audit-stat.is-button').trigger('click');
    await settle();
    expect(lastLogsCall()).toMatchObject({ failed: true });
    expect(wrapper!.text()).toContain('Mostrando solo intentos fallidos');
    expect(mocks.replace).toHaveBeenLastCalledWith({ query: expect.objectContaining({ category: 'roles', reads: '1', failed: '1' }) });
  });

  it('arranca con la persona de la URL (enlace "Ver actividad")', async () => {
    mocks.query = { userId: 'admin-1' };
    await mountView();
    expect(lastLogsCall()).toMatchObject({ userId: 'admin-1' });
  });

  it('el período rápido envía la fecha de inicio', async () => {
    await mountView();
    const combos = wrapper!.findAll('.filters-bar [role="combobox"]');
    await combos[combos.length - 1]!.trigger('click');
    await nextTick();
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
      .find((o) => o.textContent?.trim() === 'Últimos 7 días')!
      .click();
    await settle();

    const from = new Date(lastLogsCall().from as string).getTime();
    expect(Math.round((Date.now() - from) / 86_400_000)).toBe(7);
  });

  it('exporta con los mismos filtros', async () => {
    await mountView();
    const trigger = wrapper!.findAll('button').find((b) => b.text().includes('Exportar'))!;
    await trigger.trigger('click');
    await nextTick();
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
      .find((i) => i.textContent?.trim() === 'Excel (.xlsx)')!
      .click();
    await flushPromises();

    expect(mocks.exportLogs).toHaveBeenCalledWith(expect.objectContaining({ format: 'xlsx', kind: 'changes' }));
  });
});
