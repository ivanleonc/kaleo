import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import ProfileView from '@/views/ProfileView.vue';
import { useAuthStore } from '@/stores/auth.store';

const { mockGetSessions, mockRevokeSession, mockRevokeOthers, route } = vi.hoisted(() => ({
  mockGetSessions: vi.fn(),
  mockRevokeSession: vi.fn(),
  mockRevokeOthers: vi.fn(),
  route: { query: {} as Record<string, string>, path: '/profile', params: {} },
}));

vi.mock('@/services/auth.service', () => ({
  authService: {
    getProfile: vi.fn(),
    getSessions: mockGetSessions,
    revokeSession: mockRevokeSession,
    revokeOtherSessions: mockRevokeOthers,
    changePassword: vi.fn(),
    resendEmailVerification: vi.fn(),
    cancelEmailChange: vi.fn(),
  },
}));

vi.mock('@/services/notification.service', () => ({
  notificationService: {
    getPreferences: vi.fn(async () => ({ data: [] })),
    updatePreferences: vi.fn(),
  },
}));

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const session = (id: string, userAgent: string, current = false) => ({
  id,
  ipAddress: '10.0.0.1',
  userAgent,
  lastUsedAt: new Date().toISOString(),
  createdAt: '2026-12-01T00:00:00.000Z',
  expiresAt: '2026-12-31T00:00:00.000Z',
  current,
});

let wrapper: VueWrapper | null = null;

async function mountView(tab?: string) {
  route.query = tab ? { tab } : {};
  wrapper = mount(ProfileView, {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        AuthenticatedLayout: { template: '<div><slot /></div>' },
      },
      directives: { permission: {} },
    },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}

describe('ProfileView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const auth = useAuthStore();
    auth.fetchProfile = vi.fn(async () => {}) as any;
    auth.user = {
      id: 'u-1',
      email: 'ana@empresa.com',
      name: 'Ana',
      must_change_password: false,
      email_verified: true,
      password_expired: false,
      roles: [],
      permissions: [],
      tenants: [
        { id: 'c-1', name: 'RLH Enterprise', tax_id: null, slug: 'rlh', roles: ['Owner'] },
        { id: 'c-2', name: 'Otra SAS', tax_id: null, slug: 'otra', roles: ['Analista'] },
      ],
    };
    auth.activeTenantId = 'c-1';
    mockGetSessions.mockResolvedValue([
      session('s-1', CHROME_WINDOWS, true),
      session('s-2', SAFARI_IPHONE),
    ]);
    mockRevokeSession.mockResolvedValue(undefined);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.clearAllMocks();
  });

  it('no carga sesiones hasta abrir la pestaña de seguridad', async () => {
    await mountView();
    expect(mockGetSessions).not.toHaveBeenCalled();
  });

  it('lista las sesiones y marca la actual', async () => {
    const view = await mountView('security');
    const rows = view.findAll('.session-row');

    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('Chrome en Windows');
    expect(rows[0]!.text()).toContain('Esta sesión');
    expect(rows[0]!.text()).not.toContain('Cerrar sesión');
    expect(rows[1]!.text()).toContain('Safari en iPhone');
  });

  it('cierra una sesión de otro dispositivo', async () => {
    const view = await mountView('security');
    const close = view
      .findAll('.session-row')[1]!
      .findAll('button')
      .find((button) => button.text() === 'Cerrar sesión')!;

    await close.trigger('click');
    await flushPromises();

    expect(mockRevokeSession).toHaveBeenCalledWith('s-2');
    expect(view.findAll('.session-row')).toHaveLength(1);
  });

  it('muestra las empresas con el rol en cada una', async () => {
    const view = await mountView('companies');
    const rows = view.findAll('.company-row');

    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('RLH Enterprise');
    expect(rows[0]!.text()).toContain('Activa');
    expect(rows[1]!.text()).not.toContain('Activa');
    expect(rows[1]!.text()).toContain('Analista');
    expect(rows[1]!.findComponent(RouterLinkStub).props('to')).toContain('otra');
  });
});
