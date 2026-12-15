<template>
  <AuthenticatedLayout>
    <div class="settings-container">
      <UiPageHeader
        title="Configuración de la Empresa"
        subtitle="Datos de la organización, preferencias regionales y uso del plan."
      >
        <template #actions>
          <UiButton
            v-if="authStore.isSuperAdmin"
            variant="outline"
            width="auto"
            @click="goToModules"
          >
            Módulos
          </UiButton>
          <UiButton
            v-if="activeTab === 'general'"
            v-permission="Permissions.COMPANY.UPDATE"
            width="auto"
            :disabled="!company"
            @click="openEditModal"
          >
            <IconEdit :size="16" /> Editar empresa
          </UiButton>
        </template>
      </UiPageHeader>

      <UiTabs
        v-model="activeTab"
        :tabs="settingsTabs"
        group-label="Secciones de ajustes"
        panel-id-prefix="settings"
        scrollable
      />

      <!-- GENERAL -->
      <section
        v-show="activeTab === 'general'"
        id="settings-panel-general"
        role="tabpanel"
        aria-labelledby="settings-tab-general"
        class="settings-panel"
      >
        <UiCard v-if="isLoadingDetail" aria-hidden="true">
          <template #header>
            <div class="company-hero">
              <UiSkeleton variant="avatar" width="48px" height="48px" radius="var(--radius-lg)" />
              <div class="skeleton-hero-text">
                <UiSkeleton variant="title" width="180px" />
                <UiSkeleton variant="text" width="120px" />
              </div>
            </div>
          </template>
          <UiDetailGrid>
            <div v-for="n in 5" :key="n" class="info-row-skeleton">
              <UiSkeleton variant="text" width="120px" />
              <UiSkeleton variant="text" width="160px" />
            </div>
          </UiDetailGrid>
        </UiCard>

        <UiErrorState
          v-else-if="detailError"
          title="No pudimos cargar la empresa"
          :description="detailError"
          @retry="loadCompanyData"
        />

        <UiEmptyState
          v-else-if="!company"
          title="Sin empresa cargada"
          description="No se pudo obtener la información de la empresa."
        />

        <template v-else>
          <UiCard v-if="missingFields.length > 0" class="completion-card">
            <div class="completion">
              <div class="completion-copy">
                <strong>Perfil de la empresa {{ completionPercent }}% completo</strong>
                <span>
                  Falta: {{ missingFields.map((field) => field.label).join(', ') }}. Estos datos
                  aparecen en documentos, reportes y correos.
                </span>
                <div
                  class="completion-bar"
                  role="progressbar"
                  :aria-valuenow="completionPercent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-label="Perfil de la empresa completado"
                >
                  <span :style="{ width: `${completionPercent}%` }" />
                </div>
              </div>
              <UiButton
                v-permission="Permissions.COMPANY.UPDATE"
                variant="outline"
                size="sm"
                width="auto"
                @click="openEditModal"
              >
                Completar datos
              </UiButton>
            </div>
          </UiCard>

          <UiCard>
            <template #header>
              <div class="company-hero">
                <UiAvatar :src="company.logo_url" :name="company.name" size="lg" loading="eager" />
                <div>
                  <h3 class="card-title">{{ company.name }}</h3>
                  <p v-if="company.slug" class="card-description">/companies/{{ company.slug }}</p>
                </div>
              </div>
            </template>

            <div class="detail-sections">
              <div>
                <h4 class="detail-title">Identificación</h4>
                <UiDetailGrid>
                  <UiInfoRow label="Razón social">{{ company.name }}</UiInfoRow>
                  <UiInfoRow label="NIT / Tax ID">{{ company.tax_id || 'No configurado' }}</UiInfoRow>
                </UiDetailGrid>
              </div>
              <div>
                <h4 class="detail-title">Contacto</h4>
                <UiDetailGrid>
                  <UiInfoRow label="Teléfono">{{ company.phone || 'No configurado' }}</UiInfoRow>
                  <UiInfoRow label="Email">{{ company.email || 'No configurado' }}</UiInfoRow>
                </UiDetailGrid>
              </div>
              <div>
                <h4 class="detail-title">Ubicación</h4>
                <UiDetailGrid>
                  <UiInfoRow label="Dirección">{{ fullAddress || 'No configurada' }}</UiInfoRow>
                  <UiInfoRow label="Código postal">{{ company.postal_code || 'No configurado' }}</UiInfoRow>
                  <UiInfoRow label="Zona horaria">{{ company.timezone || 'No configurada' }}</UiInfoRow>
                </UiDetailGrid>
              </div>
            </div>
          </UiCard>
        </template>
      </section>

      <!-- PREFERENCIAS REGIONALES -->
      <section
        v-show="activeTab === 'regional'"
        id="settings-panel-regional"
        role="tabpanel"
        aria-labelledby="settings-tab-regional"
        class="settings-panel"
      >
        <UiCard>
          <template #header>
            <div>
              <h3 class="card-title">Moneda e idioma</h3>
              <p class="card-description">
                Se usan en reportes, documentos y montos de la empresa. Cada persona puede ajustar su
                idioma y zona horaria en Mi cuenta.
              </p>
            </div>
          </template>

          <UiAlert v-if="settingsError || settingsSaveError" type="error">
            {{ settingsSaveError || settingsError }}
          </UiAlert>

          <div v-if="isLoadingSettings" class="plan-skeleton" aria-hidden="true">
            <UiSkeleton variant="text" width="100%" />
            <UiSkeleton variant="text" width="80%" />
          </div>

          <template v-else>
            <div class="form-grid">
              <UiSelect
                v-model="regionalForm.currencyCode"
                label="Moneda"
                :options="CURRENCY_OPTIONS"
                :clearable="false"
                :disabled="!canEditCompany"
              />
              <UiSelect
                v-model="regionalForm.locale"
                label="Idioma y formato"
                :options="LOCALE_OPTIONS"
                :clearable="false"
                :disabled="!canEditCompany"
              />
            </div>

            <dl class="regional-preview" aria-label="Vista previa de formato">
              <div>
                <dt>Monto</dt>
                <dd>{{ preview.money }}</dd>
              </div>
              <div>
                <dt>Número</dt>
                <dd>{{ preview.number }}</dd>
              </div>
              <div>
                <dt>Fecha</dt>
                <dd>{{ preview.date }}</dd>
              </div>
            </dl>

            <div v-if="canEditCompany" class="regional-actions">
              <UiButton
                variant="ghost"
                width="auto"
                :disabled="!isRegionalDirty || isSavingSettings"
                @click="resetRegionalForm"
              >
                Descartar
              </UiButton>
              <UiButton
                width="auto"
                :loading="isSavingSettings"
                :disabled="!isRegionalDirty"
                @click="saveRegionalSettings"
              >
                Guardar preferencias
              </UiButton>
            </div>
          </template>
        </UiCard>
      </section>

      <!-- PLAN Y USO -->
      <section
        v-show="activeTab === 'plan'"
        id="settings-panel-plan"
        role="tabpanel"
        aria-labelledby="settings-tab-plan"
        class="settings-panel"
      >
        <UiCard v-if="isLoadingEntitlements" aria-hidden="true">
          <template #header>
            <UiSkeleton variant="title" width="180px" />
          </template>
          <div class="plan-skeleton">
            <UiSkeleton variant="text" width="100%" />
            <UiSkeleton variant="text" width="80%" />
          </div>
        </UiCard>

        <UiAlert v-else-if="entitlementsError" type="error">
          {{ entitlementsError }}
        </UiAlert>

        <template v-else-if="entitlements">
          <UiAlert v-if="entitlements.readOnly" type="warning">
            La empresa está en modo solo lectura: se pueden consultar los datos, pero no crear ni
            editar. Revisa el estado del plan.
          </UiAlert>

          <UiCard>
            <template #header>
              <div class="card-header-row">
                <div>
                  <h3 class="card-title">{{ entitlements.plan?.name || 'Sin plan asignado' }}</h3>
                  <p class="card-description">{{ planPeriodText }}</p>
                </div>
                <UiBadge v-if="entitlements.plan" :variant="planStatus.variant">
                  {{ planStatus.label }}
                </UiBadge>
              </div>
            </template>

            <h4 class="detail-title">Módulos incluidos ({{ includedModules.length }})</h4>
            <ul v-if="includedModules.length" class="module-chips">
              <li v-for="module in includedModules" :key="module.code">{{ module.name }}</li>
            </ul>
            <p v-else class="plan-limits-empty">El plan no incluye módulos adicionales.</p>
            <p class="plan-footnote">
              Los módulos básicos (equipo, roles, sedes, auditoría…) siempre están disponibles.
              <template v-if="authStore.isSuperAdmin">
                Para cambiar el plan o los módulos usa
                <router-link :to="companyPath('/modules')">Módulos</router-link>.
              </template>
              <template v-else>Para cambiar de plan, contacta a soporte.</template>
            </p>
          </UiCard>

          <UiCard>
            <template #header>
              <div>
                <h3 class="card-title">Uso y límites</h3>
                <p class="card-description">Cuánto ha usado la empresa de lo que incluye su plan.</p>
              </div>
            </template>

            <p v-if="limitRows.length === 0" class="plan-limits-empty">
              Este plan no tiene límites: el uso es ilimitado.
            </p>
            <ul v-else class="usage-list">
              <li v-for="row in limitRows" :key="row.key" class="usage-row">
                <div class="usage-head">
                  <span class="usage-name">
                    <strong>{{ row.feature }}</strong>
                    <span>{{ row.module }} · {{ row.period }}</span>
                  </span>
                  <span class="usage-value" :class="`usage-${row.state}`">{{ row.valueText }}</span>
                </div>
                <div
                  v-if="row.percent !== null"
                  class="usage-bar"
                  :class="`usage-${row.state}`"
                  role="progressbar"
                  :aria-valuenow="row.percent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-label="`${row.feature} de ${row.module}`"
                >
                  <span :style="{ width: `${Math.min(row.percent, 100)}%` }" />
                </div>
              </li>
            </ul>
          </UiCard>
        </template>
      </section>

      <!-- Edit Modal — footer generado automáticamente por UiFormModal -->
      <UiFormModal
        v-model="isEditModalOpen"
        title="Editar empresa"
        description="Actualiza la información de tu organización."
        :confirm-on-dirty="true"
        :dirty="isFormDirty"
        submit-label="Guardar cambios"
        :loading="companyStore.isLoading"
        footer-hint="Los cambios de slug pueden afectar enlaces compartidos de la empresa."
        @submit="handleSubmit"
      >
        <UiAlert v-if="companyStore.error" type="error">{{ companyStore.error }}</UiAlert>

        <UiFormSection
          title="Información general"
          description="Datos legales y enlace público de la organización."
        >
          <div class="form-grid">
            <div class="span-2">
              <UiInput
                v-model="form.name"
                label="Nombre de la Empresa"
                required
              />
            </div>
            <UiInput
              v-model="form.tax_id"
              label="Tax ID / NIT / RFC"
              placeholder="Ej. TAX-12345"
            />
            <div class="slug-field">
              <UiInput
                v-model="form.slug"
                label="Identificador (slug)"
                placeholder="mi-empresa"
                :error="slugError"
              />
              <p class="slug-preview">
                URL: /companies/{{ form.slug || 'se-genera-automaticamente' }}/settings
              </p>
              <UiAlert v-if="slugChangedWarning" type="warning" class="slug-warning">
                {{ slugChangedWarning }}
              </UiAlert>
            </div>
          </div>
        </UiFormSection>

        <UiFormSection
          title="Marca"
          description="El logo se muestra en la barra lateral y en los reportes."
        >
          <UiInput
            v-model="form.logo_url"
            label="URL del Logo"
            placeholder="https://..."
            type="url"
          />
          <div v-if="form.logo_url.trim()" class="logo-preview">
            <img
              :src="form.logo_url.trim()"
              alt="Vista previa del logo de la empresa"
              @load="logoBroken = false"
              @error="logoBroken = true"
            />
            <p v-if="logoBroken" class="logo-preview-error">
              Esta URL no cargó ninguna imagen. Revisa el enlace antes de guardar.
            </p>
          </div>
        </UiFormSection>

        <UiFormSection title="Contacto" description="Canales de atención de la empresa.">
          <div class="form-grid">
            <UiInput v-model="form.phone" label="Teléfono" autocomplete="tel" />
            <UiInput v-model="form.email" label="Email" type="email" autocomplete="email" />
            <div class="span-2">
              <UiInput v-model="form.address" label="Dirección" autocomplete="street-address" />
            </div>
          </div>
        </UiFormSection>

        <UiFormSection title="Ubicación" description="Dirección fiscal y zona horaria.">
          <div class="form-grid">
            <UiInput v-model="form.city" label="Ciudad" autocomplete="address-level2" />
            <UiInput v-model="form.state" label="Estado / Departamento" autocomplete="address-level1" />
            <UiInput v-model="form.country" label="País" autocomplete="country-name" />
            <UiInput v-model="form.postal_code" label="Código postal" autocomplete="postal-code" />
            <div class="span-2">
              <UiTimezoneSelect v-model="form.timezone" />
            </div>
          </div>
        </UiFormSection>
      </UiFormModal>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCompanyStore } from '@/stores/company.store';
import { useAuthStore } from '@/stores/auth.store';
import { companyService } from '@/services/company.service';
import { entitlementService } from '@/services/entitlement.service';
import { companySettingsService } from '@/services/company-settings.service';
import type { CompanySettings, EntitlementLimit, EntitlementsSnapshot } from '@saas/shared';
import { useModal } from '@/composables/useModal';
import { useAsyncData } from '@/composables/useAsyncData';
import type { CompanyDetail } from '@/types/company';

import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiFormSection from '@/components/ui/UiFormSection.vue';
import UiTimezoneSelect from '@/components/ui/UiTimezoneSelect.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiDetailGrid from '@/components/ui/UiDetailGrid.vue';
import UiInfoRow from '@/components/ui/UiInfoRow.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import type { BadgeVariant, UiTabItem } from '@/types/ui';
import { IconBuilding, IconEdit, IconPackage, IconWorld } from '@tabler/icons-vue';
import { useModulesStore } from '@/stores/modules.store';
import { CURRENCY_OPTIONS, LOCALE_OPTIONS, regionalPreview } from '@/utils/regional';
import { useToast } from '@/composables/useToast';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useDirtyForm } from '@/composables/useDirtyForm';
import { emptyToUndefined } from '@/utils/text';
import { apiErrorMessage } from '@/utils/error';
import { Permissions } from '@/constants/permissions';

const companyStore = useCompanyStore();
const authStore = useAuthStore();
const toast = useToast();
const route = useRoute();
const router = useRouter();
const { companyId, companyPath } = useCompanyPath();

function goToModules() {
  router.push(companyPath('/modules'));
}

const modulesStore = useModulesStore();
const canEditCompany = computed(() => authStore.hasPermission(Permissions.COMPANY.UPDATE));

// --- TABS (sincronizadas con ?tab=) ---
type SettingsTab = 'general' | 'regional' | 'plan';
const TAB_VALUES: SettingsTab[] = ['general', 'regional', 'plan'];
const tabFromQuery = (value: unknown): SettingsTab =>
  TAB_VALUES.includes(value as SettingsTab) ? (value as SettingsTab) : 'general';

const activeTab = ref<SettingsTab>(tabFromQuery(route.query.tab));
const settingsTabs: UiTabItem[] = [
  { value: 'general', label: 'General', icon: IconBuilding },
  { value: 'regional', label: 'Regional', icon: IconWorld },
  { value: 'plan', label: 'Plan y uso', icon: IconPackage },
];

watch(activeTab, (tab) => {
  if (route.query.tab === tab || (tab === 'general' && !route.query.tab)) return;
  void router.replace({ query: { ...route.query, tab: tab === 'general' ? undefined : tab } });
});
watch(
  () => route.query.tab,
  (tab) => {
    activeTab.value = tabFromQuery(tab);
  },
);

// useModal en lugar de ref(false) — patrón consistente con Members/Branches
const editModal = useModal();
const isEditModalOpen = editModal.isOpen;

// useAsyncData reemplaza el bloque manual isLoadingDetail/detailError/loadCompanyData/watch/onMounted
const {
  data: company,
  isLoading: isLoadingDetail,
  error: detailError,
  reload: loadCompanyData,
} = useAsyncData(
  async () => {
    if (!companyId.value) return null;
    const result = await companyService.getCompany(companyId.value);
    return result.data as CompanyDetail;
  },
  {
    watch: computed(() => authStore.activeTenantId),
    onBeforeFetch: () => { companyStore.error = null; },
    errorMessage: 'No pudimos cargar la empresa',
  },
);
const {
  data: entitlements,
  isLoading: isLoadingEntitlements,
  error: entitlementsError,
} = useAsyncData(
  async () => {
    if (!companyId.value) return null;
    const result = await entitlementService.getSnapshot();
    return result.data as EntitlementsSnapshot;
  },
  {
    watch: computed(() => authStore.activeTenantId),
    errorMessage: 'No pudimos cargar el plan',
  },
);
const {
  data: companySettings,
  isLoading: isLoadingSettings,
  error: settingsError,
  reload: reloadSettings,
} = useAsyncData(
  async () => {
    if (!companyId.value) return null;
    const result = await companySettingsService.get();
    return result.data as CompanySettings;
  },
  {
    watch: computed(() => authStore.activeTenantId),
    errorMessage: 'No pudimos cargar las preferencias',
  },
);

const regionalForm = reactive({
  currencyCode: 'COP',
  locale: 'es-CO',
});
const isSavingSettings = ref(false);
const settingsSaveError = ref<string | null>(null);

watch(
  companySettings,
  (value) => {
    if (!value) return;
    savedRegional.value = { currencyCode: value.currencyCode, locale: value.locale };
    resetRegionalForm();
  },
  { immediate: true },
);

const savedRegional = ref({ currencyCode: 'COP', locale: 'es-CO' });
const isRegionalDirty = computed(
  () =>
    regionalForm.currencyCode !== savedRegional.value.currencyCode ||
    regionalForm.locale !== savedRegional.value.locale,
);
const preview = computed(() => regionalPreview(regionalForm.locale, regionalForm.currencyCode));

function resetRegionalForm() {
  regionalForm.currencyCode = savedRegional.value.currencyCode;
  regionalForm.locale = savedRegional.value.locale;
}

async function saveRegionalSettings() {
  isSavingSettings.value = true;
  settingsSaveError.value = null;
  try {
    await companySettingsService.update({
      currencyCode: regionalForm.currencyCode,
      locale: regionalForm.locale,
    });
    toast.success('Preferencias regionales actualizadas');
    await reloadSettings();
  } catch (error) {
    settingsSaveError.value = apiErrorMessage(error, 'No se pudieron guardar las preferencias');
  } finally {
    isSavingSettings.value = false;
  }
}
const form = reactive({
  name: '',
  tax_id: '',
  logo_url: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  country: '',
  postal_code: '',
  timezone: '',
  slug: '',
});

const fullAddress = computed(() => {
  if (!company.value) return '';
  return [company.value.address, company.value.city, company.value.state, company.value.country]
    .filter(Boolean)
    .join(', ');
});

/** Datos que conviene tener para documentos y reportes. */
const PROFILE_FIELDS: { key: keyof CompanyDetail; label: string }[] = [
  { key: 'tax_id', label: 'NIT' },
  { key: 'logo_url', label: 'logo' },
  { key: 'phone', label: 'teléfono' },
  { key: 'email', label: 'email' },
  { key: 'address', label: 'dirección' },
  { key: 'city', label: 'ciudad' },
  { key: 'country', label: 'país' },
  { key: 'timezone', label: 'zona horaria' },
];

const missingFields = computed(() =>
  company.value
    ? PROFILE_FIELDS.filter((field) => !String(company.value?.[field.key] ?? '').trim())
    : [],
);
const completionPercent = computed(() =>
  Math.round(((PROFILE_FIELDS.length - missingFields.value.length) / PROFILE_FIELDS.length) * 100),
);

const PLAN_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Activo', variant: 'success' },
  trialing: { label: 'En prueba', variant: 'info' },
  past_due: { label: 'Pago pendiente', variant: 'warning' },
  canceled: { label: 'Cancelado', variant: 'danger' },
  expired: { label: 'Vencido', variant: 'danger' },
};
const planStatus = computed(
  () =>
    PLAN_STATUS[entitlements.value?.plan?.status ?? ''] ?? {
      label: entitlements.value?.plan?.status ?? '—',
      variant: 'neutral' as BadgeVariant,
    },
);

function longDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(date);
}

const planPeriodText = computed(() => {
  const plan = entitlements.value?.plan;
  if (!plan) return 'La empresa no tiene un plan activo.';
  if (plan.status === 'trialing' && entitlements.value?.trialEndsAt) {
    return `Prueba hasta el ${longDate(entitlements.value.trialEndsAt)}`;
  }
  if (plan.currentPeriodEnd) return `Periodo actual hasta el ${longDate(plan.currentPeriodEnd)}`;
  return `Desde el ${longDate(plan.currentPeriodStart)}`;
});

function moduleName(code: string): string {
  return modulesStore.modules.find((module) => module.code === code)?.name ?? code;
}

const includedModules = computed(() =>
  (entitlements.value?.modules ?? [])
    .filter((code) => !code.startsWith('core.'))
    .map((code) => ({ code, name: moduleName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es')),
);

const FEATURE_LABELS: Record<string, string> = {
  create: 'Registros creados',
  seats: 'Usuarios',
  users: 'Usuarios',
  members: 'Miembros',
  projects: 'Proyectos',
  documents: 'Documentos',
  storage_mb: 'Almacenamiento (MB)',
  messages: 'Mensajes',
  ai_messages: 'Mensajes de IA',
  branches: 'Sedes',
};

function featureLabel(code: string): string {
  if (FEATURE_LABELS[code]) return FEATURE_LABELS[code];
  const text = code.replace(/[._]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const PERIOD_LABELS: Record<string, string> = {
  month: 'se reinicia cada mes',
  year: 'se reinicia cada año',
  none: 'total',
};

const limitRows = computed(() =>
  effectiveLimits.value.map((limit) => {
    const used = usageFor(limit);
    const max = limit.limitValue;
    const percent = max === null ? null : max === 0 ? 100 : Math.round((used / max) * 100);
    const state = percent === null ? 'ok' : percent >= 100 ? 'full' : percent >= 80 ? 'warn' : 'ok';
    return {
      key: `${limit.moduleCode}:${limit.featureCode}`,
      module: moduleName(limit.moduleCode),
      feature: featureLabel(limit.featureCode),
      period: PERIOD_LABELS[limit.period] ?? limit.period,
      valueText: max === null ? `${used} · Ilimitado` : `${used} de ${max}`,
      percent,
      state,
    };
  }),
);

const effectiveLimits = computed<EntitlementLimit[]>(() => {
  const map = new Map<string, EntitlementLimit>();
  for (const limit of entitlements.value?.limits ?? []) {
    map.set(`${limit.moduleCode}:${limit.featureCode}`, limit);
  }
  for (const override of entitlements.value?.overrides ?? []) {
    map.set(`${override.moduleCode}:${override.featureCode}`, override);
  }
  return [...map.values()];
});

function usageFor(limit: EntitlementLimit): number {
  return (
    entitlements.value?.usage.find(
      (item) =>
        item.moduleCode === limit.moduleCode && item.featureCode === limit.featureCode,
    )?.used ?? 0
  );
}

const logoBroken = ref(false);

const fillForm = () => {
  if (!company.value) return;
  logoBroken.value = false;
  form.name = company.value.name || '';
  form.tax_id = company.value.tax_id || '';
  form.logo_url = company.value.logo_url || '';
  form.phone = company.value.phone || '';
  form.email = company.value.email || '';
  form.address = company.value.address || '';
  form.city = company.value.city || '';
  form.state = company.value.state || '';
  form.country = company.value.country || '';
  form.postal_code = company.value.postal_code || '';
  form.timezone = company.value.timezone || '';
  form.slug = company.value.slug || '';
};

const { isDirty: isFormDirty, capture: snapshotForm } = useDirtyForm(() => ({ ...form }));

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugError = computed(() => {
  const value = form.slug.trim();
  if (!value) return null;
  if (value.length > 100) return 'Máximo 100 caracteres';
  if (!slugPattern.test(value)) return 'Solo minúsculas, números y guiones';
  return null;
});

const slugChangedWarning = computed(() => {
  const next = form.slug.trim().toLowerCase();
  const current = (company.value?.slug || '').toLowerCase();
  if (!next || !current || next === current || slugError.value) return null;
  return 'Cambiar el identificador actualizará la URL de la empresa. Los enlaces y marcadores anteriores dejarán de funcionar.';
});

const openEditModal = () => {
  fillForm();
  companyStore.error = null;
  snapshotForm();
  editModal.open();
};

const handleSubmit = async () => {
  if (!companyId.value) return;
  if (slugError.value) return;

  try {
    const result = await companyStore.updateCompany(companyId.value, {
      name: form.name,
      tax_id: emptyToUndefined(form.tax_id),
      logo_url: emptyToUndefined(form.logo_url),
      phone: emptyToUndefined(form.phone),
      email: emptyToUndefined(form.email),
      address: emptyToUndefined(form.address),
      city: emptyToUndefined(form.city),
      state: emptyToUndefined(form.state),
      country: emptyToUndefined(form.country),
      postal_code: emptyToUndefined(form.postal_code),
      timezone: emptyToUndefined(form.timezone),
      slug: form.slug.trim() ? form.slug.trim().toLowerCase() : null,
    });

    if (result && (result as CompanyDetail).id) {
      company.value = result as CompanyDetail;
      authStore.updateTenant(companyId.value, {
        name: company.value.name,
        tax_id: company.value.tax_id,
        slug: company.value.slug,
      });
    } else {
      // Sin resultado en la respuesta: recargamos via useAsyncData
      await loadCompanyData();
    }

    isEditModalOpen.value = false;
    toast.success('Empresa actualizada correctamente');
    // Canoniza la URL al slug guardado: la ruta con el slug viejo ya no resolvería.
    const target = companyPath('/settings');
    if (target && target !== route.path) {
      router.replace(target);
    }
  } catch {
    // Error manejado por UiAlert
  }
};
</script>

<style scoped>
.settings-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 960px;
}

.settings-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.card-header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
}

.detail-sections {
  display: grid;
  gap: var(--space-5);
}

.detail-title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

/* Completitud del perfil */
.completion {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.completion-copy {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1;
  min-width: 0;
}

.completion-copy strong {
  font-size: var(--text-sm);
  color: var(--text-main);
}

.completion-copy > span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.completion-bar,
.usage-bar {
  height: 6px;
  margin-top: var(--space-1);
  border-radius: 999px;
  background: var(--bg-app);
  overflow: hidden;
}

.completion-bar span,
.usage-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--primary);
  transition: width 0.3s ease;
}

/* Preferencias regionales */
.regional-preview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-3);
  margin: var(--space-4) 0 0;
  padding: var(--space-3) var(--space-4);
  border: 1px dashed var(--border);
  border-radius: var(--radius);
}

.regional-preview dt {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.regional-preview dd {
  margin: 2px 0 0;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-main);
}

/* Plan */
.module-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.module-chips li {
  padding: 2px var(--space-3);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: var(--text-sm);
  color: var(--text-main);
}

.plan-footnote {
  margin: var(--space-4) 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.plan-footnote a {
  color: var(--primary);
}

.usage-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.usage-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}

.usage-name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.usage-name strong {
  font-size: var(--text-sm);
  color: var(--text-main);
}

.usage-name span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.usage-value {
  flex-shrink: 0;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  color: var(--text-main);
}

.usage-value.usage-warn {
  color: var(--color-warning-text, var(--color-warning));
}

.usage-value.usage-full {
  color: var(--color-danger-text);
}

.usage-bar.usage-warn span {
  background: var(--color-warning);
}

.usage-bar.usage-full span {
  background: var(--color-danger);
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

.company-hero {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.skeleton-hero-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}

.slug-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1;
}

.slug-preview {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
  font-family: var(--font-mono);
  word-break: break-all;
}

.slug-warning {
  margin-top: var(--space-1);
}

.logo-preview {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.logo-preview img {
  width: 56px;
  height: 56px;
  object-fit: contain;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background-color: var(--bg-app);
}

.logo-preview-error {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-danger-text);
  line-height: 1.4;
}

.plan-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}



.plan-limits-empty {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}





.regional-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

@media (max-width: 640px) {
  .completion {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
