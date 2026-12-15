<template>
  <AuthenticatedLayout>
    <div class="profile-container">
      <UiPageHeader
        title="Mi cuenta"
        subtitle="Tu perfil, la seguridad de tu cuenta, notificaciones y empresas."
      />

      <!-- Encabezado: identidad -->
      <div class="profile-hero">
        <UiAvatar :src="profileAvatar" :name="profileName || profileEmail" size="xl" loading="eager" />
        <div class="profile-identity">
          <h2 class="profile-hero-name">{{ profileName || '---' }}</h2>
          <span class="profile-hero-email">{{ profileEmail }}</span>
          <span v-if="profilePosition" class="profile-hero-position">{{ profilePosition }}</span>
        </div>
        <UiButton variant="outline" size="sm" width="auto" class="profile-hero-action" @click="openProfileModal">
          <IconEdit :size="14" /> Editar perfil
        </UiButton>
      </div>

      <UiAlert v-if="profileLoadError" type="warning">
        {{ profileLoadError }}
        <UiButton size="sm" variant="ghost" width="auto" @click="retryProfileLoad">Reintentar</UiButton>
      </UiAlert>

      <UiAlert
        v-if="authStore.user && authStore.user.email_verified === false && !authStore.user.pending_email"
        type="warning"
      >
        Tu correo <strong>{{ authStore.user.email }}</strong> todavía no está verificado.
        Revisa tu bandeja (y la carpeta de spam) y abre el enlace que te enviamos.
        <span class="pending-actions">
          <UiButton variant="outline" size="sm" width="auto" :loading="isResending" @click="handleResend">
            Reenviar enlace
          </UiButton>
        </span>
      </UiAlert>

      <UiAlert v-if="authStore.user?.pending_email" type="info">
        Tienes un cambio de correo pendiente a <strong>{{ authStore.user?.pending_email }}</strong>.
        Revísalo para verificarlo.
        <span class="pending-actions">
          <UiButton variant="outline" size="sm" width="auto" :loading="isResending" @click="handleResend">
            Reenviar verificación
          </UiButton>
          <UiButton variant="ghost" size="sm" width="auto" @click="isCancelEmailConfirmOpen = true">
            Cancelar cambio
          </UiButton>
        </span>
      </UiAlert>

      <UiConfirmDialog
        v-model="isCancelEmailConfirmOpen"
        title="Cancelar cambio de correo"
        variant="danger"
        confirm-label="Sí, cancelar"
        @confirm="handleCancelPending"
      >
        ¿Seguro que deseas cancelar el cambio de correo a <strong>{{ authStore.user?.pending_email }}</strong>?
      </UiConfirmDialog>

      <UiTabs
        v-model="activeTab"
        :tabs="accountTabs"
        group-label="Secciones de la cuenta"
        panel-id-prefix="account"
        scrollable
      />

      <!-- PERFIL -->
      <section
        v-show="activeTab === 'profile'"
        id="account-panel-profile"
        role="tabpanel"
        aria-labelledby="account-tab-profile"
        class="account-panel"
      >
        <UiCard>
          <template #header>
            <div class="card-header-row">
              <div>
                <h3 class="card-title">Datos personales</h3>
                <p class="card-description">Así te ven los demás miembros de tus empresas.</p>
              </div>
              <UiButton variant="outline" size="sm" width="auto" @click="openProfileModal">
                <IconEdit :size="14" /> Editar
              </UiButton>
            </div>
          </template>

          <UiDetailGrid v-if="isLoadingProfile" aria-hidden="true">
            <div v-for="n in 4" :key="n" class="info-row-skeleton">
              <UiSkeleton variant="text" width="100px" />
              <UiSkeleton variant="text" width="160px" />
            </div>
          </UiDetailGrid>
          <UiDetailGrid v-else>
            <UiInfoRow label="Nombre">{{ profileName || 'Sin nombre' }}</UiInfoRow>
            <UiInfoRow label="Correo electrónico">{{ profileEmail }}</UiInfoRow>
            <UiInfoRow label="Teléfono">{{ authStore.user?.phone || 'No configurado' }}</UiInfoRow>
            <UiInfoRow label="Cargo">{{ profilePosition || 'No configurado' }}</UiInfoRow>
            <UiInfoRow label="Documento">{{ documentLabel || 'No configurado' }}</UiInfoRow>
          </UiDetailGrid>
        </UiCard>

        <UiCard>
          <template #header>
            <div>
              <h3 class="card-title">Preferencias regionales</h3>
              <p class="card-description">
                Se usan para mostrarte fechas y horas. Si no eliges, se usan las de la empresa.
              </p>
            </div>
          </template>
          <UiDetailGrid>
            <UiInfoRow label="Zona horaria">{{ authStore.user?.timezone || 'La de la empresa' }}</UiInfoRow>
            <UiInfoRow label="Idioma">{{ localeLabel(authStore.user?.locale) || 'El de la empresa' }}</UiInfoRow>
          </UiDetailGrid>
        </UiCard>
      </section>

      <!-- SEGURIDAD -->
      <section
        v-show="activeTab === 'security'"
        id="account-panel-security"
        role="tabpanel"
        aria-labelledby="account-tab-security"
        class="account-panel"
      >
        <UiCard>
          <template #header>
            <div class="card-header-row">
              <div>
                <h3 class="card-title">Contraseña</h3>
                <p class="card-description">
                  Usa una contraseña larga y distinta a la de otros servicios.
                </p>
              </div>
              <UiButton variant="outline" size="sm" width="auto" @click="openPasswordModal">
                <IconKey :size="14" /> Cambiar contraseña
              </UiButton>
            </div>
          </template>
          <p class="card-description">
            Al cambiarla se cierran tus sesiones en otros dispositivos.
          </p>
        </UiCard>

        <UiCard>
          <template #header>
            <div class="card-header-row">
              <div>
                <h3 class="card-title">Sesiones activas</h3>
                <p class="card-description">
                  Dispositivos donde tu cuenta tiene la sesión abierta. Cierra los que no reconozcas.
                </p>
              </div>
              <UiButton
                variant="outline"
                size="sm"
                width="auto"
                :disabled="otherSessions.length === 0 || isLoadingSessions"
                @click="isRevokeOthersOpen = true"
              >
                <IconLogout :size="14" /> Cerrar las demás
              </UiButton>
            </div>
          </template>

          <UiAlert v-if="sessionsError" type="error">
            {{ sessionsError }}
            <UiButton size="sm" variant="ghost" width="auto" @click="loadSessions">Reintentar</UiButton>
          </UiAlert>

          <div v-if="isLoadingSessions" class="session-list" aria-hidden="true">
            <div v-for="n in 2" :key="n" class="session-row">
              <UiSkeleton variant="avatar" width="36px" height="36px" />
              <UiSkeleton variant="text" width="220px" />
            </div>
          </div>

          <ul v-else-if="sessions.length" class="session-list">
            <li v-for="session in sessions" :key="session.id" class="session-row">
              <span class="session-icon" aria-hidden="true">
                <component :is="deviceIcon(session)" :size="20" stroke-width="1.6" />
              </span>
              <div class="session-copy">
                <strong>
                  {{ deviceOf(session).label }}
                  <UiBadge v-if="session.current" size="sm" variant="success">Esta sesión</UiBadge>
                </strong>
                <span>
                  <template v-if="session.ipAddress">{{ session.ipAddress }} · </template>
                  {{ session.current ? 'Activa ahora' : `Última actividad: ${relative(session.lastUsedAt)}` }}
                  · Desde {{ formatDate(session.createdAt) }}
                </span>
              </div>
              <UiButton
                v-if="!session.current"
                variant="ghost"
                size="sm"
                width="auto"
                :loading="revokingSessionId === session.id"
                @click="revokeSession(session)"
              >
                Cerrar sesión
              </UiButton>
            </li>
          </ul>

          <p v-else-if="!sessionsError" class="card-description">No hay sesiones abiertas.</p>

          <p class="session-note">
            Un dispositivo desconectado puede seguir activo hasta 15 minutos, hasta que expire su acceso.
          </p>
        </UiCard>

        <UiConfirmDialog
          v-model="isRevokeOthersOpen"
          title="Cerrar las demás sesiones"
          variant="danger"
          confirm-label="Cerrar sesiones"
          @confirm="revokeOtherSessions"
        >
          Se cerrará tu sesión en {{ otherSessions.length }}
          {{ otherSessions.length === 1 ? 'dispositivo' : 'dispositivos' }}. Esta sesión sigue abierta.
        </UiConfirmDialog>
      </section>

      <!-- NOTIFICACIONES -->
      <section
        v-show="activeTab === 'notifications'"
        id="account-panel-notifications"
        role="tabpanel"
        aria-labelledby="account-tab-notifications"
        class="account-panel"
      >
        <UiCard>
          <template #header>
            <div class="card-header-row">
              <div>
                <h3 class="card-title">Notificaciones</h3>
                <p class="card-description">
                  Elige cómo quieres recibir cada tipo de aviso. El historial in-app también respeta
                  estas preferencias.
                </p>
              </div>
              <UiButton
                size="sm"
                width="auto"
                :loading="isSavingPreferences"
                :disabled="isLoadingPreferences || !arePreferencesDirty"
                @click="saveNotificationPreferences"
              >
                Guardar
              </UiButton>
            </div>
          </template>

          <UiAlert v-if="notificationsError" type="error">{{ notificationsError }}</UiAlert>

          <div v-if="isLoadingPreferences" class="preference-list" aria-hidden="true">
            <div v-for="n in 3" :key="n" class="preference-row">
              <UiSkeleton variant="text" width="180px" />
              <UiSkeleton variant="text" width="140px" />
            </div>
          </div>

          <div v-else class="preference-list">
            <div v-for="preference in notificationPreferences" :key="preference.category" class="preference-row">
              <div class="preference-copy">
                <strong>{{ preference.name }}</strong>
                <span>{{ preference.description }}</span>
              </div>
              <div class="preference-channels">
                <UiSwitch v-model="preference.inApp" label="In-app" />
                <UiSwitch v-model="preference.email" label="Email" />
              </div>
            </div>
          </div>
        </UiCard>
      </section>

      <!-- EMPRESAS -->
      <section
        v-show="activeTab === 'companies'"
        id="account-panel-companies"
        role="tabpanel"
        aria-labelledby="account-tab-companies"
        class="account-panel"
      >
        <UiCard>
          <template #header>
            <div>
              <h3 class="card-title">Mis empresas</h3>
              <p class="card-description">
                Empresas a las que perteneces y el rol que tienes en cada una. Los roles los asigna el
                administrador de cada empresa.
              </p>
            </div>
          </template>

          <ul v-if="tenants.length" class="company-list">
            <li v-for="tenant in tenants" :key="tenant.id" class="company-row">
              <UiAvatar :name="tenant.name" size="sm" />
              <div class="company-copy">
                <strong>
                  {{ tenant.name }}
                  <UiBadge v-if="tenant.id === authStore.activeTenantId" size="sm" variant="info">
                    Activa
                  </UiBadge>
                </strong>
                <span class="company-roles">
                  <UiBadge v-for="role in tenant.roles" :key="role" size="sm" variant="neutral">
                    {{ role }}
                  </UiBadge>
                  <span v-if="tenant.roles.length === 0">Sin rol asignado</span>
                </span>
              </div>
              <router-link
                v-if="tenant.id !== authStore.activeTenantId && companyPathFor(tenant, '/dashboard')"
                :to="companyPathFor(tenant, '/dashboard')"
                class="company-link"
              >
                Ir a la empresa
              </router-link>
            </li>
          </ul>
          <p v-else class="card-description">Todavía no perteneces a ninguna empresa.</p>
        </UiCard>
      </section>

      <!-- Profile Edit Modal — footer generado automáticamente por UiFormModal -->
      <UiFormModal
        v-model="isProfileModalOpen"
        title="Editar perfil"
        description="Actualiza tu información personal."
        :confirm-on-dirty="true"
        :dirty="isProfileDirty"
        submit-label="Guardar cambios"
        :loading="isSavingProfile"
        footer-hint="Si cambias el correo, deberás verificarlo antes de que se aplique."
        @submit="handleProfileSubmit"
      >
        <UiAlert v-if="errorMessage" type="error">{{ errorMessage }}</UiAlert>

        <UiFormSection
          title="Datos personales"
          description="Tu nombre y datos de contacto dentro de la organización."
        >
          <div class="form-grid">
            <UiInput v-model="form.name" label="Nombre completo" required />
            <UiInput
              v-model="form.email"
              label="Correo electrónico"
              type="email"
              autocomplete="email"
              required
            />
            <UiAlert v-if="emailChangeNotice" type="info" class="span-2">
              {{ emailChangeNotice }}
            </UiAlert>
            <UiInput v-model="form.phone" label="Teléfono" type="tel" autocomplete="tel" />
            <UiInput v-model="form.position" label="Cargo" type="text" />
            <UiInput v-model="form.document_type" label="Tipo Doc." type="text" placeholder="CC" />
            <UiInput v-model="form.document_number" label="Núm. Documento" type="text" />
          </div>
        </UiFormSection>

        <UiFormSection
          title="Preferencias"
          description="Foto y configuración regional. Vacío = se usa la de la empresa."
        >
          <div class="form-grid">
            <div class="span-2 avatar-field">
              <UiAvatar :src="form.avatar_url.trim() || undefined" :name="form.name || form.email" size="lg" />
              <UiInput v-model="form.avatar_url" label="URL de Foto" type="url" placeholder="https://..." />
            </div>
            <UiTimezoneSelect v-model="form.timezone" />
            <UiSelect
              v-model="form.locale"
              label="Idioma"
              placeholder="El de la empresa"
              :options="profileLocaleOptions"
            />
          </div>
        </UiFormSection>
      </UiFormModal>

      <!-- Password Change Modal — footer generado automáticamente por UiFormModal -->
      <UiFormModal
        v-model="isPasswordModalOpen"
        title="Cambiar contraseña"
        description="Ingresa tu contraseña actual y la nueva contraseña."
        :confirm-on-dirty="true"
        :dirty="isPasswordDirty"
        submit-label="Actualizar contraseña"
        :loading="isChangingPassword"
        footer-hint="Se cerrarán las demás sesiones activas después del cambio."
        @submit="handlePasswordChange"
      >
        <UiAlert v-if="passwordError" type="error">{{ passwordError }}</UiAlert>

        <UiFormSection
          title="Credenciales"
          description="Usa una contraseña larga y distinta a la de otros servicios."
        >
          <UiInput
            v-model="passwordForm.currentPassword"
            label="Contraseña actual"
            type="password"
            required
          />
          <UiInput
            v-model="passwordForm.newPassword"
            label="Nueva contraseña"
            type="password"
            required
          />

          <UiPasswordStrength v-model="passwordForm.newPassword" />

          <UiInput
            v-model="passwordForm.confirmPassword"
            label="Confirmar nueva contraseña"
            type="password"
            :error="passwordMismatchError"
            @blur="passwordConfirmTouched = true"
            required
          />
        </UiFormSection>
      </UiFormModal>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth.store';
import { authService } from '@/services/auth.service';
import { userService } from '@/services/user.service';
import { useModal } from '@/composables/useModal';

import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiFormSection from '@/components/ui/UiFormSection.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiPasswordStrength from '@/components/ui/UiPasswordStrength.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import UiConfirmDialog from '@/components/ui/UiConfirmDialog.vue';
import UiDetailGrid from '@/components/ui/UiDetailGrid.vue';
import UiInfoRow from '@/components/ui/UiInfoRow.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiTimezoneSelect from '@/components/ui/UiTimezoneSelect.vue';
import type { UiTabItem } from '@/types/ui';
import type { UserSession } from '@/types/auth';
import { describeUserAgent } from '@/utils/user-agent';
import { LOCALE_OPTIONS } from '@/utils/regional';
import { formatDate as formatDateValue, formatRelativeTime } from '@/utils/date';
import { companyPathFor } from '@/utils/tenant';
import {
  IconBell,
  IconBuilding,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDevices,
  IconEdit,
  IconKey,
  IconLogout,
  IconShieldLock,
  IconUser,
} from '@tabler/icons-vue';
import { notificationService } from '@/services/notification.service';
import type { NotificationPreference } from '@/types/notification';
import { useToast } from '@/composables/useToast';
import { passwordErrorMessage } from '@/utils/password';
import { apiErrorMessage } from '@/utils/error';
import { emptyToUndefined } from '@/utils/text';
import { useDirtyForm } from '@/composables/useDirtyForm';

const authStore = useAuthStore();
const toast = useToast();
const route = useRoute();
const router = useRouter();

// --- TABS (sincronizadas con ?tab= para poder enlazar a una sección) ---
type AccountTab = 'profile' | 'security' | 'notifications' | 'companies';
const TAB_VALUES: AccountTab[] = ['profile', 'security', 'notifications', 'companies'];

function tabFromQuery(value: unknown): AccountTab {
  return TAB_VALUES.includes(value as AccountTab) ? (value as AccountTab) : 'profile';
}

const activeTab = ref<AccountTab>(tabFromQuery(route.query.tab));
const tenants = computed(() => authStore.user?.tenants ?? []);

const accountTabs = computed<UiTabItem[]>(() => [
  { value: 'profile', label: 'Perfil', icon: IconUser },
  { value: 'security', label: 'Seguridad', icon: IconShieldLock },
  { value: 'notifications', label: 'Notificaciones', icon: IconBell },
  { value: 'companies', label: 'Empresas', icon: IconBuilding, count: tenants.value.length },
]);

watch(activeTab, (tab) => {
  if (tab === 'security' && !sessionsLoaded.value) void loadSessions();
  if (route.query.tab === tab || (tab === 'profile' && !route.query.tab)) return;
  void router.replace({ query: { ...route.query, tab: tab === 'profile' ? undefined : tab } });
});

watch(
  () => route.query.tab,
  (tab) => {
    activeTab.value = tabFromQuery(tab);
  },
);

// --- SESIONES ---
const sessions = ref<UserSession[]>([]);
const isLoadingSessions = ref(false);
const sessionsLoaded = ref(false);
const sessionsError = ref<string | null>(null);
const revokingSessionId = ref<string | null>(null);
const isRevokeOthersOpen = ref(false);
const otherSessions = computed(() => sessions.value.filter((session) => !session.current));

async function loadSessions(): Promise<void> {
  isLoadingSessions.value = true;
  sessionsError.value = null;
  try {
    sessions.value = await authService.getSessions();
    sessionsLoaded.value = true;
  } catch (error) {
    sessionsError.value = apiErrorMessage(error, 'No pudimos cargar tus sesiones');
  } finally {
    isLoadingSessions.value = false;
  }
}

async function revokeSession(session: UserSession): Promise<void> {
  revokingSessionId.value = session.id;
  try {
    await authService.revokeSession(session.id);
    sessions.value = sessions.value.filter((item) => item.id !== session.id);
    toast.success(`Sesión cerrada en ${deviceOf(session).label}`);
  } catch (error) {
    toast.error(apiErrorMessage(error, 'No se pudo cerrar la sesión'));
  } finally {
    revokingSessionId.value = null;
  }
}

async function revokeOtherSessions(): Promise<void> {
  try {
    const closed = await authService.revokeOtherSessions();
    sessions.value = sessions.value.filter((session) => session.current);
    toast.success(closed === 1 ? 'Se cerró 1 sesión' : `Se cerraron ${closed} sesiones`);
  } catch (error) {
    toast.error(apiErrorMessage(error, 'No se pudieron cerrar las sesiones'));
  }
}

function deviceOf(session: UserSession) {
  return describeUserAgent(session.userAgent);
}

function deviceIcon(session: UserSession) {
  const kind = deviceOf(session).kind;
  if (kind === 'mobile') return IconDeviceMobile;
  if (kind === 'tablet') return IconDeviceTablet;
  if (kind === 'desktop') return IconDeviceDesktop;
  return IconDevices;
}

function relative(value: string): string {
  return formatRelativeTime(value).toLowerCase();
}

function formatDate(value: string): string {
  return formatDateValue(value, authStore.user?.timezone ?? undefined);
}

// --- DATOS DERIVADOS DEL PERFIL ---
const documentLabel = computed(() =>
  [authStore.user?.document_type, authStore.user?.document_number].filter(Boolean).join(' '),
);

function localeLabel(value: string | null | undefined): string {
  if (!value) return '';
  return LOCALE_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

// --- PROFILE LOADING ---
const isLoadingProfile = ref(true);
const profileLoadError = ref<string | null>(null);

const loadProfile = async () => {
  isLoadingProfile.value = true;
  profileLoadError.value = null;
  try {
    await authStore.fetchProfile();
  } catch (err: any) {
    profileLoadError.value = apiErrorMessage(err, 'No pudimos cargar tu perfil');
  } finally {
    isLoadingProfile.value = false;
  }
};

const retryProfileLoad = () => loadProfile();

// --- PROFILE ---
// useModal en lugar de ref(false) — consistente con el resto de vistas
const profileModal = useModal();
const isProfileModalOpen = profileModal.isOpen;

const isSavingProfile = ref(false);
const errorMessage = ref<string | null>(null);

const form = reactive({
  name: '',
  email: '',
  phone: '',
  avatar_url: '',
  position: '',
  document_type: '',
  document_number: '',
  timezone: '',
  locale: '',
});

/** Opciones de idioma; conserva un valor heredado (ej. "es") si no está en la lista. */
const profileLocaleOptions = computed(() => {
  const current = form.locale;
  if (!current || LOCALE_OPTIONS.some((option) => option.value === current)) return LOCALE_OPTIONS;
  return [{ label: current, value: current }, ...LOCALE_OPTIONS];
});

const isResending = ref(false);
const isCancelEmailConfirmOpen = ref(false);

const profileName = computed(() => authStore.user?.name || '');
const profileEmail = computed(() => authStore.user?.email || '');
const profileAvatar = computed(() => authStore.user?.avatar_url || '');
const profilePosition = computed(() => authStore.user?.position || '');

// Aviso solo cuando el email del form difiere del actual: cambiarlo dispara
// un flujo de verificación al guardar.
const emailChangeNotice = computed(() => {
  const current = (authStore.user?.email || '').trim().toLowerCase();
  const next = form.email.trim().toLowerCase();
  if (!next || !current || next === current) return null;
  return 'Si guardas este cambio, recibirás un enlace de verificación en la nueva dirección antes de que se active.';
});

onMounted(async () => {
  await Promise.all([
    loadProfile(),
    loadNotificationPreferences(),
    activeTab.value === 'security' ? loadSessions() : Promise.resolve(),
  ]);
});

// --- NOTIFICATION PREFERENCES ---
const notificationPreferences = ref<NotificationPreference[]>([]);
const isLoadingPreferences = ref(true);
const isSavingPreferences = ref(false);
const notificationsError = ref<string | null>(null);

const savedPreferences = ref('');
const serializePreferences = () =>
  JSON.stringify(notificationPreferences.value.map((p) => [p.category, p.inApp, p.email]));
const arePreferencesDirty = computed(() => serializePreferences() !== savedPreferences.value);

async function loadNotificationPreferences(): Promise<void> {
  isLoadingPreferences.value = true;
  notificationsError.value = null;
  try {
    notificationPreferences.value = (await notificationService.getPreferences()).data;
    savedPreferences.value = serializePreferences();
  } catch (error) {
    notificationsError.value = apiErrorMessage(
      error,
      'No pudimos cargar tus preferencias de notificación',
    );
  } finally {
    isLoadingPreferences.value = false;
  }
}

async function saveNotificationPreferences(): Promise<void> {
  isSavingPreferences.value = true;
  notificationsError.value = null;
  try {
    const response = await notificationService.updatePreferences(
      notificationPreferences.value.map((preference) => ({
        category: preference.category,
        inApp: preference.inApp,
        email: preference.email,
      })),
    );
    notificationPreferences.value = response.data;
    savedPreferences.value = serializePreferences();
    toast.success('Preferencias de notificación actualizadas');
  } catch (error) {
    notificationsError.value = apiErrorMessage(
      error,
      'No pudimos guardar tus preferencias de notificación',
    );
  } finally {
    isSavingPreferences.value = false;
  }
}

const { isDirty: isProfileDirty, capture: snapshotProfileForm } = useDirtyForm(() => ({ ...form }));

const openProfileModal = () => {
  const user = authStore.user;
  form.name = user?.name || '';
  form.email = user?.email || '';
  form.phone = user?.phone || '';
  form.avatar_url = user?.avatar_url || '';
  form.position = user?.position || '';
  form.document_type = user?.document_type || '';
  form.document_number = user?.document_number || '';
  form.timezone = user?.timezone || '';
  form.locale = user?.locale || '';
  errorMessage.value = null;
  snapshotProfileForm();
  profileModal.open();
};

const handleProfileSubmit = async () => {
  isSavingProfile.value = true;
  errorMessage.value = null;

  try {
    const result = await userService.updateProfile({
      name: form.name,
      email: form.email,
      phone: emptyToUndefined(form.phone),
      avatar_url: emptyToUndefined(form.avatar_url),
      position: emptyToUndefined(form.position),
      document_type: emptyToUndefined(form.document_type),
      document_number: emptyToUndefined(form.document_number),
      timezone: emptyToUndefined(form.timezone),
      locale: emptyToUndefined(form.locale),
    });
    authStore.updateProfileData({
      name: form.name,
      phone: form.phone || null,
      avatar_url: form.avatar_url || null,
      position: form.position || null,
      document_type: form.document_type || null,
      document_number: form.document_number || null,
      timezone: form.timezone || null,
      locale: form.locale || null,
      pending_email: result?.data?.pending_email ?? authStore.user?.pending_email ?? null,
    });
    isProfileModalOpen.value = false;
    toast.success(result?.message || 'Perfil actualizado correctamente');
  } catch (error: any) {
    errorMessage.value = apiErrorMessage(error, 'Error al actualizar perfil');
  } finally {
    isSavingProfile.value = false;
  }
};

const handleResend = async () => {
  isResending.value = true;
  try {
    const result = await authService.resendEmailVerification();
    toast.success(`Verificación reenviada a ${result.email}`);
  } catch (error: any) {
    toast.error(apiErrorMessage(error, 'No se pudo reenviar la verificación'));
  } finally {
    isResending.value = false;
  }
};

const handleCancelPending = async () => {
  try {
    await authService.cancelEmailChange();
    authStore.updateProfileData({ pending_email: null });
    toast.success('Cambio de correo cancelado');
  } catch (error: any) {
    toast.error(apiErrorMessage(error, 'No se pudo cancelar el cambio'));
  }
};

// --- PASSWORD ---
// useModal en lugar de ref(false) — consistente con el resto de vistas
const passwordModal = useModal();
const isPasswordModalOpen = passwordModal.isOpen;

const passwordError = ref('');
const isChangingPassword = ref(false);

const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});

const passwordConfirmTouched = ref(false);
const passwordMismatchError = computed(() =>
  passwordConfirmTouched.value && passwordForm.confirmPassword && passwordForm.newPassword !== passwordForm.confirmPassword
    ? 'Las contraseñas no coinciden.'
    : null
);

// useDirtyForm en lugar del snapshot manual con JSON.stringify
// (unificación con el patrón del resto de vistas - Fase A4)
const { isDirty: isPasswordDirty, capture: snapshotPasswordForm } = useDirtyForm(() => ({ ...passwordForm }));

const openPasswordModal = () => {
  passwordForm.currentPassword = '';
  passwordForm.newPassword = '';
  passwordForm.confirmPassword = '';
  passwordConfirmTouched.value = false;
  passwordError.value = '';
  snapshotPasswordForm();
  passwordModal.open();
};

// Password strength
const handlePasswordChange = async () => {
  if (!passwordForm.currentPassword) {
    passwordError.value = 'Ingresa tu contraseña actual.';
    return;
  }

  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordError.value = 'Las contraseñas no coinciden.';
    return;
  }

  const passwordRuleError = passwordErrorMessage(passwordForm.newPassword);
  if (passwordRuleError) {
    passwordError.value = passwordRuleError;
    return;
  }

  isChangingPassword.value = true;
  passwordError.value = '';

  try {
    await authService.changePassword(passwordForm.currentPassword, passwordForm.newPassword);
    isPasswordModalOpen.value = false;
    toast.success('Contraseña actualizada correctamente');
    if (sessionsLoaded.value) void loadSessions();
  } catch (error: any) {
    passwordError.value = apiErrorMessage(error, 'Error al cambiar contraseña');
  } finally {
    isChangingPassword.value = false;
  }
};
</script>

<style scoped>
.profile-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 880px;
}

.account-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.profile-hero-action {
  margin-left: auto;
  flex-shrink: 0;
}

.avatar-field {
  display: flex;
  align-items: flex-end;
  gap: var(--space-3);
}

.avatar-field > :last-child {
  flex: 1;
  min-width: 0;
}

/* Sesiones */
.session-list,
.company-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.session-row,
.company-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}

.session-row + .session-row,
.company-row + .company-row {
  border-top: 1px solid var(--border);
}

.session-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--radius);
  background: var(--bg-app);
  color: var(--text-muted);
}

.session-copy,
.company-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.session-copy strong,
.company-copy strong {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.session-copy span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.session-note {
  margin: var(--space-3) 0 0;
  font-size: var(--text-xs);
  color: var(--text-light);
}

.company-roles {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.company-link {
  flex-shrink: 0;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--primary);
  text-decoration: none;
}

.company-link:hover {
  text-decoration: underline;
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}

.card-header-row > :last-child {
  flex-shrink: 0;
}

.profile-hero {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-5);
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.profile-hero-position {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.pending-actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.profile-identity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.profile-hero-name {
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--text-main);
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-hero-email {
  font-size: var(--text-sm);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Skeleton de filas en la card de carga */
.info-row-skeleton {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--border);
}
.info-row-skeleton:last-child { border-bottom: none; }

/* Preferencias de notificación */
.preference-list {
  display: flex;
  flex-direction: column;
}

.preference-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) 0;
}

.preference-row + .preference-row {
  border-top: 1px solid var(--border);
}

.preference-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.preference-copy strong {
  font-size: var(--text-sm);
  color: var(--text-main);
}

.preference-copy span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.preference-channels {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-shrink: 0;
}

@media (max-width: 560px) {
  .preference-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .preference-channels {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
