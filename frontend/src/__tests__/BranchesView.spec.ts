import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import BranchesView from '@/views/BranchesView.vue';
import BranchTeamModal from '@/components/features/branches/BranchTeamModal.vue';
import { useAuthStore } from '@/stores/auth.store';

const mocks = vi.hoisted(() => ({
  getBranches: vi.fn(),
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
  deleteBranch: vi.fn(),
  getBranchMembers: vi.fn(),
  setBranchMembers: vi.fn(),
  getMembers: vi.fn(),
}));

vi.mock('@/services/branch.service', () => ({
  branchService: {
    getBranches: mocks.getBranches,
    createBranch: mocks.createBranch,
    updateBranch: mocks.updateBranch,
    deleteBranch: mocks.deleteBranch,
    getBranchMembers: mocks.getBranchMembers,
    setBranchMembers: mocks.setBranchMembers,
    exportBranches: vi.fn(),
  },
}));
vi.mock('@/services/member.service', () => ({ memberService: { getMembers: mocks.getMembers } }));
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { companyId: 'company-1' }, path: '/companies/company-1/branches', query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const branch = (patch: Record<string, unknown>) => ({
  id: 'b-1',
  company_id: 'company-1',
  name: 'Centro',
  address: null,
  city: 'Bogotá',
  state: null,
  country: 'Colombia',
  postal_code: null,
  phone: null,
  email: null,
  is_active: true,
  is_main: false,
  members_count: 0,
  manager_name: null,
  created_at: '',
  updated_at: '',
  ...patch,
});

const BRANCHES = [
  branch({ id: 'b-1', name: 'Centro', is_main: true, members_count: 3 }),
  branch({ id: 'b-2', name: 'Norte', members_count: 2 }),
  branch({ id: 'b-3', name: 'Sur', members_count: 0 }),
];

let wrapper: VueWrapper | null = null;

async function mountView() {
  wrapper = mount(BranchesView, {
    global: {
      stubs: { RouterLink: RouterLinkStub, AuthenticatedLayout: { template: '<div><slot /></div>' } },
      directives: { permission: {} },
    },
    attachTo: document.body,
  });
  await flushPromises();
  await flushPromises();
  return wrapper;
}

const rowOf = (name: string) =>
  Array.from(document.querySelectorAll('tbody tr')).find((r) => r.textContent?.includes(name)) as HTMLElement;

async function openRowMenu(name: string) {
  rowOf(name).querySelector<HTMLButtonElement>('.row-actions button')!.click();
  await nextTick();
  await nextTick();
}

const menuItem = (label: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    (i) => i.textContent?.trim() === label,
  );

beforeEach(() => {
  setActivePinia(createPinia());
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.getBranches.mockResolvedValue({ success: true, data: BRANCHES.map((b) => ({ ...b })), total: 3, page: 1, limit: 20 });
  mocks.getMembers.mockResolvedValue({ success: true, data: [], total: 0, page: 1, limit: 20 });
  const auth = useAuthStore();
  auth.user = { id: 'admin-1', name: 'Admin', email: 'a@acme.co', tenants: [{ id: 'company-1', name: 'Acme', slug: 'acme' }] } as any;
  auth.activeTenantId = 'company-1';
  auth.hasPermission = (() => true) as any;
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
});

describe('BranchesView', () => {
  it('muestra el equipo de cada sede y quién no tiene responsable', async () => {
    await mountView();
    expect(rowOf('Centro').textContent).toContain('3 personas');
    expect(rowOf('Sur').textContent).toContain('Sin asignar');
    expect(rowOf('Norte').textContent).toContain('Sin responsable');
  });

  it('la principal no ofrece desactivarse; las demás pueden volverse principal', async () => {
    await mountView();
    await openRowMenu('Centro');
    expect(menuItem('Desactivar')).toBeUndefined();
    expect(menuItem('Marcar como principal')).toBeUndefined();
    document.body.click();
    await nextTick();

    mocks.updateBranch.mockResolvedValue({ success: true, data: branch({ id: 'b-2', name: 'Norte', is_main: true }) });
    await openRowMenu('Norte');
    menuItem('Marcar como principal')!.click();
    await flushPromises();
    expect(mocks.updateBranch).toHaveBeenCalledWith('b-2', { is_main: true });
  });

  it('explica por qué no se puede eliminar una sede con equipo y ofrece gestionarlo', async () => {
    await mountView();
    await openRowMenu('Norte');
    menuItem('Eliminar')!.click();
    await flushPromises();

    expect(document.body.textContent).toContain('Todavía no puedes eliminar esta sede');
    expect(document.body.textContent).toContain('2 personas asignadas');
    expect(mocks.deleteBranch).not.toHaveBeenCalled();
  });

  it('una sede sin equipo se elimina con confirmación', async () => {
    mocks.deleteBranch.mockResolvedValue({ success: true });
    await mountView();
    await openRowMenu('Sur');
    menuItem('Eliminar')!.click();
    await flushPromises();

    const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Eliminar',
    )!;
    confirm.click();
    await flushPromises();
    expect(mocks.deleteBranch).toHaveBeenCalledWith('b-3');
  });
});

describe('BranchTeamModal', () => {
  const PEOPLE = [
    { id: 'u-1', name: 'Ana', email: 'ana@acme.co', roles: ['Viewer'], status: 'active' },
    { id: 'u-2', name: 'Beto', email: 'beto@acme.co', roles: ['Admin'], status: 'active' },
    { id: 'u-3', name: 'Caro', email: 'caro@acme.co', roles: ['Viewer'], status: 'active' },
  ];

  async function mountModal(canEdit = true) {
    mocks.getBranchMembers.mockResolvedValue([
      { user_id: 'u-1', name: 'Ana', email: 'ana@acme.co', avatar_url: null, roles: ['Viewer'] },
    ]);
    mocks.getMembers.mockResolvedValue({ success: true, data: PEOPLE, total: 3, page: 1, limit: 100 });
    wrapper = mount(BranchTeamModal, {
      props: { modelValue: true, branch: branch({ id: 'b-2', name: 'Norte' }) as any, canEdit },
      attachTo: document.body,
    });
    await flushPromises();
    return wrapper;
  }

  it('marca a los asignados, avisa quién ve todas las sedes y guarda solo cambios', async () => {
    mocks.setBranchMembers.mockResolvedValue({ count: 2 });
    await mountModal();

    const rows = Array.from(document.querySelectorAll<HTMLLabelElement>('.team-row.is-selectable'));
    expect(rows[0]!.textContent).toContain('Ana');
    expect(rows[0]!.querySelector('input')!.checked).toBe(true);
    expect(rows.find((r) => r.textContent?.includes('Beto'))!.textContent).toContain('Ve todas las sedes');

    const save = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Guardar equipo')!;
    expect(save().disabled).toBe(true);

    const caro = rows.find((r) => r.textContent?.includes('Caro'))!.querySelector('input')!;
    caro.click();
    await nextTick();
    expect(document.body.textContent).toContain('1 por agregar');

    save().click();
    await flushPromises();
    expect(mocks.setBranchMembers).toHaveBeenCalledWith('b-2', ['u-1', 'u-3']);
    expect(wrapper!.emitted('saved')?.[0]).toEqual([2]);
  });

  it('sin permiso de edición solo lista el equipo', async () => {
    await mountModal(false);
    expect(mocks.getMembers).not.toHaveBeenCalled();
    expect(document.querySelector('.team-row.is-selectable')).toBeNull();
    expect(document.body.textContent).toContain('ana@acme.co');
  });
});
