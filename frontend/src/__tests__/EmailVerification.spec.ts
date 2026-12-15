import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import EmailVerificationBanner from '@/components/features/account/EmailVerificationBanner.vue';
import VerifyEmailView from '@/views/VerifyEmailView.vue';
import { useAuthStore } from '@/stores/auth.store';

const mocks = vi.hoisted(() => ({
  resend: vi.fn(),
  verify: vi.fn(),
  getProfile: vi.fn(),
  push: vi.fn(),
  query: {} as Record<string, string>,
}));

vi.mock('@/services/auth.service', () => ({
  authService: {
    resendEmailVerification: mocks.resend,
    verifyEmail: mocks.verify,
    getProfile: mocks.getProfile,
  },
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({ push: mocks.push }),
}));

function loginAs(patch: Record<string, unknown> = {}) {
  const auth = useAuthStore();
  auth.user = {
    id: 'u-1',
    email: 'ana@acme.co',
    name: 'Ana',
    must_change_password: false,
    email_verified: false,
    password_expired: false,
    pending_email: null,
    roles: [],
    permissions: [],
    tenants: [{ id: 'c-1', name: 'Acme', tax_id: null, slug: 'acme', roles: [] }],
    ...patch,
  } as any;
  auth.accessToken = 'token';
  auth.activeTenantId = 'c-1';
  return auth;
}

beforeEach(() => {
  setActivePinia(createPinia());
  sessionStorage.clear();
  Object.values(mocks).forEach((m) => typeof m === 'function' && (m as any).mockReset());
  mocks.query = {};
});

afterEach(() => vi.useRealTimers());

describe('aviso de verificación de correo', () => {
  const mountBanner = () => mount(EmailVerificationBanner);

  it('solo aparece si el correo actual no está verificado', () => {
    loginAs();
    expect(mountBanner().find('.email-banner').text()).toContain('ana@acme.co');

    setActivePinia(createPinia());
    loginAs({ email_verified: true });
    expect(mountBanner().find('.email-banner').exists()).toBe(false);

    // Con un cambio de correo en curso el aviso lo da Mi Cuenta.
    setActivePinia(createPinia());
    loginAs({ pending_email: 'nuevo@acme.co' });
    expect(mountBanner().find('.email-banner').exists()).toBe(false);
  });

  it('reenvía el enlace y espera un minuto antes de permitir otro', async () => {
    vi.useFakeTimers();
    loginAs();
    mocks.resend.mockResolvedValue({ success: true, email: 'ana@acme.co' });
    const wrapper = mountBanner();

    const button = wrapper.findAll('button').find((b) => b.text() === 'Reenviar correo')!;
    await button.trigger('click');
    await flushPromises();

    expect(mocks.resend).toHaveBeenCalledTimes(1);
    expect(button.text()).toBe('Reenviar en 60s');
    expect(button.attributes('disabled')).toBeDefined();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(button.text()).toBe('Reenviar correo');
  });

  it('se puede ocultar durante la sesión del navegador', async () => {
    loginAs();
    const wrapper = mountBanner();
    await wrapper.find('.email-banner-close').trigger('click');

    expect(wrapper.find('.email-banner').exists()).toBe(false);
    expect(mountBanner().find('.email-banner').exists()).toBe(false);
  });
});

describe('pantalla de confirmación del enlace', () => {
  const mountView = () =>
    mount(VerifyEmailView, {
      global: {
        stubs: {
          RouterLink: RouterLinkStub,
          'router-link': RouterLinkStub,
          AuthLayout: { template: '<div><slot /></div>' },
        },
      },
    });

  it('con sesión abierta verifica, refresca el perfil y lleva al panel de la empresa', async () => {
    const auth = loginAs();
    mocks.query = { token: 'abc' };
    mocks.verify.mockResolvedValue({ success: true, data: { email: 'ana@acme.co', changed: false } });
    mocks.getProfile.mockResolvedValue({ data: { ...auth.user, email_verified: true } });

    const wrapper = mountView();
    await flushPromises();

    expect(mocks.verify).toHaveBeenCalledWith('abc');
    expect(wrapper.text()).toContain('Tu correo quedó verificado');
    expect(auth.user?.email_verified).toBe(true);

    await wrapper.findAll('button').find((b) => b.text() === 'Ir a Kaleo')!.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith('/companies/acme/dashboard');
  });

  it('informa el correo nuevo cuando era un cambio de correo', async () => {
    mocks.query = { token: 'abc' };
    mocks.verify.mockResolvedValue({ success: true, data: { email: 'nuevo@acme.co', changed: true } });

    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('Tu correo ahora es nuevo@acme.co');
    expect(wrapper.text()).toContain('Ir al inicio de sesión');
  });

  it('sin token o con un enlace vencido explica cómo pedir otro', async () => {
    mocks.verify.mockRejectedValue({ response: { data: { message: 'El enlace ha expirado. Solicita uno nuevo.' } } });
    mocks.query = { token: 'viejo' };

    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('El enlace ha expirado');
    expect(wrapper.text()).toContain('Inicia sesión para pedir un enlace nuevo');
  });
});
