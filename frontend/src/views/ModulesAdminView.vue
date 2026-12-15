<template>
  <AuthenticatedLayout>
    <div class="modules-admin-container">
      <UiPageHeader
        :title="`Plan y módulos · ${company?.name ?? 'Empresa'}`"
        subtitle="El plan decide qué módulos puede usar la empresa; aquí ves cuáles están activos y los activas o desactivas."
      />

      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <!-- Plan de la empresa -->
      <UiCard class="subscription-card">
        <UiSkeleton v-if="isLoading" variant="text" width="50%" />

        <div v-else class="subscription">
          <div class="subscription-main">
            <span class="subscription-label">Plan actual</span>
            <h2 class="subscription-plan">
              {{ subscription?.planName ?? 'Sin plan asignado' }}
              <UiBadge v-if="subscription" :variant="statusInfo.variant" size="sm">
                {{ statusInfo.label }}
              </UiBadge>
            </h2>
            <p class="subscription-meta">
              <template v-if="currentPlan">{{ formatPlanPrice(currentPlan) }} · </template>
              {{ periodText }}
            </p>
            <p class="subscription-meta">
              {{ activeBusinessCount }} de {{ businessModules.length }} módulos de negocio activos
            </p>
          </div>
          <div class="subscription-actions">
            <UiButton width="auto" :disabled="plans.length === 0" @click="isChangePlanOpen = true">
              <IconArrowsExchange :size="16" /> {{ subscription ? 'Cambiar plan' : 'Asignar plan' }}
            </UiButton>
            <router-link :to="companyPath('/plans')" class="inline-link">Ver catálogo de planes</router-link>
          </div>
        </div>
      </UiCard>

      <!-- Filtros -->
      <div v-if="!isLoading && catalog.length > 0" class="modules-toolbar">
        <div class="filter-tabs" role="radiogroup" aria-label="Filtrar módulos">
          <button
            v-for="option in filterOptions"
            :key="option.value"
            type="button"
            role="radio"
            class="filter-tab"
            :class="{ 'is-active': filter === option.value }"
            :aria-checked="filter === option.value"
            @click="filter = option.value"
          >
            {{ option.label }} <span class="filter-count">{{ option.count }}</span>
          </button>
        </div>
        <UiSearchInput v-model="search" placeholder="Buscar módulo" class="modules-search" />
      </div>

      <div v-if="isLoading" class="modules-grid" aria-hidden="true">
        <UiCard v-for="n in 6" :key="n">
          <UiSkeleton variant="title" width="60%" />
          <UiSkeleton variant="text" width="90%" />
          <UiSkeleton variant="text" width="40%" />
        </UiCard>
      </div>

      <UiEmptyState
        v-else-if="catalog.length === 0"
        title="Sin módulos registrados"
        description="El catálogo de módulos está vacío."
      />

      <UiEmptyState
        v-else-if="groups.length === 0"
        title="Sin resultados"
        description="Ningún módulo coincide con el filtro."
      />

      <section
        v-for="group in groups"
        v-else
        :key="group.key"
        class="module-group"
        :aria-labelledby="`module-group-${group.key}`"
      >
        <header class="module-group-header">
          <div>
            <h2 :id="`module-group-${group.key}`" class="module-group-title">{{ group.label }}</h2>
            <p class="module-group-description">{{ group.description }}</p>
          </div>
          <span class="module-group-count">
            {{ activeCount(group.modules) }} de {{ group.modules.length }} activos
          </span>
        </header>

        <div class="modules-grid">
          <UiCard
            v-for="module in group.modules"
            :key="module.code"
            class="module-card"
            :class="`state-${stateOf(module).kind}`"
            :data-module="module.code"
          >
            <div class="module-card-header">
              <h3 class="module-title" :title="module.code">{{ module.name }}</h3>
              <UiBadge size="sm" :variant="stateOf(module).variant">
                {{ stateOf(module).label }}
              </UiBadge>
            </div>

            <p v-if="module.dependsOn.length > 0" class="module-meta">
              Requiere: <strong>{{ dependencyNames(module) }}</strong>
            </p>
            <p v-if="stateOf(module).hint" class="module-hint">{{ stateOf(module).hint }}</p>
            <p v-if="stateOf(module).kind === 'not_in_plan'" class="module-hint">
              <template v-if="plansWith(module).length > 0">
                Incluido en: <strong>{{ plansWith(module).join(', ') }}</strong>.
              </template>
              <template v-else>Ningún plan lo incluye todavía.</template>
            </p>

            <div class="module-footer">
              <UiSwitch
                v-if="!module.isCore && stateOf(module).kind !== 'not_in_plan'"
                :model-value="stateOf(module).on"
                :disabled="savingCode !== null"
                :label="stateOf(module).on ? 'Activo' : 'Inactivo'"
                @update:model-value="(value: boolean) => requestToggle(module, value)"
              />
              <span v-else-if="module.isCore" class="module-note">Siempre incluido</span>
              <UiButton
                v-else
                variant="outline"
                size="sm"
                width="auto"
                @click="isChangePlanOpen = true"
              >
                Cambiar plan
              </UiButton>
              <UiButton
                v-if="stateOf(module).kind !== 'not_in_plan'"
                variant="ghost"
                size="sm"
                width="auto"
                :aria-label="`Ajustes avanzados de ${module.name}`"
                @click="openConfig(module)"
              >
                <IconSettings :size="14" /> Ajustes
              </UiButton>
            </div>
          </UiCard>
        </div>
      </section>

      <ChangePlanModal
        v-model="isChangePlanOpen"
        :plans="plans"
        :catalog="catalog"
        :current-plan-code="subscription?.planCode ?? null"
        :company-name="company?.name ?? 'la empresa'"
        :loading="assigningPlan"
        @confirm="assignPlan"
      />

      <UiConfirmDialog
        v-model="isDisableConfirmOpen"
        :title="`Desactivar ${pendingDisable?.module.name ?? 'módulo'}`"
        variant="danger"
        confirm-label="Desactivar"
        @confirm="confirmDisable"
      >
        Las personas de {{ company?.name ?? 'la empresa' }} dejarán de verlo en el menú.
        <template v-if="pendingDisable && pendingDisable.dependents.length > 0">
          También se desactivará <strong>{{ pendingDisable.dependents.join(', ') }}</strong>, que lo
          necesita.
        </template>
        Los datos se conservan y vuelven a verse si lo reactivas.
      </UiConfirmDialog>

      <UiFormModal
        v-model="isConfigModalOpen"
        title="Ajustes avanzados del módulo"
        :description="configModule ? `${configModule.name} · ${company?.name ?? ''}` : ''"
        submit-label="Guardar ajustes"
        :loading="isSavingConfig"
        @submit="saveConfig"
      >
        <UiAlert type="info">
          Opciones técnicas en formato JSON para esta empresa. Normalmente no hace falta cambiarlas.
        </UiAlert>
        <UiAlert v-if="configError" type="error">{{ configError }}</UiAlert>
        <UiTextarea
          v-model="configText"
          label="Configuración (JSON)"
          :rows="12"
          :disabled="isLoadingConfig || isSavingConfig"
        />
      </UiFormModal>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type {
  CompanySubscriptionRecord,
  EnabledModule,
  ModuleManifest,
  PlanRecord,
} from '@saas/shared';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiSearchInput from '@/components/ui/UiSearchInput.vue';
import UiConfirmDialog from '@/components/ui/UiConfirmDialog.vue';
import ChangePlanModal, { type ChangePlanPayload } from '@/components/features/plans/ChangePlanModal.vue';
import { IconArrowsExchange, IconSettings } from '@tabler/icons-vue';
import { moduleService } from '@/services/module.service';
import { planAdminService } from '@/services/plan-admin.service';
import { useModulesStore } from '@/stores/modules.store';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { groupModules } from '@/utils/module-catalog';
import { formatPlanPrice, subscriptionStatus } from '@/utils/plan-format';
import type { BadgeVariant } from '@/types/ui';

type ModuleStateKind = 'core' | 'enabled' | 'trial' | 'read_only' | 'disabled' | 'not_in_plan';
type Filter = 'all' | 'active' | 'inactive' | 'not_in_plan';

interface ModuleState {
  kind: ModuleStateKind;
  label: string;
  variant: BadgeVariant;
  on: boolean;
  hint?: string;
}

const toast = useToast();
const modulesStore = useModulesStore();
const { companyId, company, companyPath } = useCompanyPath();

const catalog = ref<ModuleManifest[]>([]);
const available = ref<EnabledModule[]>([]);
const plans = ref<PlanRecord[]>([]);
const subscription = ref<CompanySubscriptionRecord | null>(null);
const isLoading = ref(true);
const savingCode = ref<string | null>(null);
const assigningPlan = ref(false);
const isChangePlanOpen = ref(false);
const error = ref<string | null>(null);
const filter = ref<Filter>('all');
const search = ref('');

const pendingDisable = ref<{ module: ModuleManifest; dependents: string[] } | null>(null);
const isDisableConfirmOpen = computed({
  get: () => pendingDisable.value !== null,
  set: (value: boolean) => {
    if (!value) pendingDisable.value = null;
  },
});

const configModule = ref<ModuleManifest | null>(null);
const configText = ref('{}');
const configError = ref<string | null>(null);
const isLoadingConfig = ref(false);
const isSavingConfig = ref(false);
const isConfigModalOpen = computed({
  get: () => configModule.value !== null,
  set: (value: boolean) => {
    if (!value) configModule.value = null;
  },
});

const statusByCode = computed(
  () => new Map(available.value.map((module) => [module.code, module.status])),
);
const byCode = computed(() => new Map(catalog.value.map((module) => [module.code, module])));
const currentPlan = computed(() =>
  plans.value.find((plan) => plan.code === subscription.value?.planCode),
);
const statusInfo = computed(() => subscriptionStatus(subscription.value?.status));
const businessModules = computed(() => catalog.value.filter((module) => !module.isCore));
const activeBusinessCount = computed(
  () => businessModules.value.filter((module) => stateOf(module).on).length,
);

function longDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(date);
}

const periodText = computed(() => {
  const current = subscription.value;
  if (!current) return 'Asigna un plan para habilitar módulos de negocio.';
  if (current.status === 'trialing' && current.currentPeriodEnd) {
    return `Prueba hasta el ${longDate(current.currentPeriodEnd)}`;
  }
  if (current.currentPeriodEnd) return `Vigente hasta el ${longDate(current.currentPeriodEnd)}`;
  return `Desde el ${longDate(current.currentPeriodStart)}`;
});

function stateOf(module: ModuleManifest): ModuleState {
  if (module.isCore) {
    return { kind: 'core', label: 'Plataforma', variant: 'info', on: true };
  }
  switch (statusByCode.value.get(module.code)) {
    case 'enabled':
      return { kind: 'enabled', label: 'Activo', variant: 'success', on: true };
    case 'trial':
      return { kind: 'trial', label: 'En prueba', variant: 'info', on: true };
    case 'read_only':
      return {
        kind: 'read_only',
        label: 'Solo lectura',
        variant: 'warning',
        on: true,
        hint: 'Salió del plan: la empresa puede consultar sus datos, pero no crear ni editar.',
      };
    case 'disabled':
      return {
        kind: 'disabled',
        label: 'Desactivado',
        variant: 'neutral',
        on: false,
        hint: 'Incluido en el plan, pero oculto para esta empresa.',
      };
    default:
      return { kind: 'not_in_plan', label: 'Fuera del plan', variant: 'neutral', on: false };
  }
}

function matchesFilter(module: ModuleManifest): boolean {
  const state = stateOf(module);
  if (filter.value === 'active') return state.on;
  if (filter.value === 'inactive') return state.kind === 'disabled';
  if (filter.value === 'not_in_plan') return state.kind === 'not_in_plan';
  return true;
}

const filteredCatalog = computed(() => {
  const term = search.value.trim().toLowerCase();
  return catalog.value.filter(
    (module) =>
      matchesFilter(module) &&
      (!term || module.name.toLowerCase().includes(term) || module.code.includes(term)),
  );
});

const groups = computed(() => groupModules(filteredCatalog.value));

const filterOptions = computed(() => {
  const count = (kind: Filter) =>
    catalog.value.filter((module) => {
      const state = stateOf(module);
      if (kind === 'active') return state.on;
      if (kind === 'inactive') return state.kind === 'disabled';
      if (kind === 'not_in_plan') return state.kind === 'not_in_plan';
      return true;
    }).length;
  return [
    { value: 'all' as Filter, label: 'Todos', count: count('all') },
    { value: 'active' as Filter, label: 'Activos', count: count('active') },
    { value: 'inactive' as Filter, label: 'Desactivados', count: count('inactive') },
    { value: 'not_in_plan' as Filter, label: 'Fuera del plan', count: count('not_in_plan') },
  ];
});

function activeCount(list: ModuleManifest[]): number {
  return list.filter((module) => stateOf(module).on).length;
}

function moduleName(code: string): string {
  return byCode.value.get(code)?.name ?? code;
}

function dependencyNames(module: ModuleManifest): string {
  return module.dependsOn.map(moduleName).join(', ');
}

/** Planes activos que incluyen el módulo (para los que están fuera del plan). */
function plansWith(module: ModuleManifest): string[] {
  return plans.value
    .filter((plan) => plan.isActive && plan.modules.includes(module.code))
    .map((plan) => plan.name);
}

/** Módulos activos que dependen (directa o indirectamente) de `code`, del más profundo al más cercano. */
function activeDependents(code: string): ModuleManifest[] {
  const result: ModuleManifest[] = [];
  const visit = (current: string) => {
    for (const module of catalog.value) {
      if (!module.dependsOn.includes(current) || module.isCore) continue;
      if (!stateOf(module).on || result.includes(module)) continue;
      visit(module.code);
      result.push(module);
    }
  };
  visit(code);
  return result;
}

/** Dependencias (no core) que faltan activar, de la más básica a la más cercana. */
function missingDependencies(module: ModuleManifest): ModuleManifest[] {
  const result: ModuleManifest[] = [];
  const visit = (current: ModuleManifest) => {
    for (const code of current.dependsOn) {
      const dependency = byCode.value.get(code);
      if (!dependency || dependency.isCore || stateOf(dependency).on || result.includes(dependency)) continue;
      visit(dependency);
      result.push(dependency);
    }
  };
  visit(module);
  return result;
}

async function load() {
  isLoading.value = true;
  error.value = null;
  try {
    const [catalogResponse, availableResponse, plansResponse, subscriptionResponse] =
      await Promise.all([
        moduleService.getCatalog(),
        moduleService.getAvailable(),
        planAdminService.list(),
        companyId.value
          ? planAdminService.getSubscription(companyId.value)
          : Promise.resolve({ success: true, data: null }),
      ]);
    catalog.value = catalogResponse.data;
    available.value = availableResponse.data;
    plans.value = plansResponse.data;
    subscription.value = subscriptionResponse.data;
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudieron cargar los módulos');
  } finally {
    isLoading.value = false;
  }
}

/** Recarga la vista y el sidebar (que lee el store de módulos). */
async function refresh() {
  await load();
  if (companyId.value) await modulesStore.load(companyId.value, true);
}

function requestToggle(module: ModuleManifest, next: boolean) {
  if (module.isCore) return;
  if (next) {
    void applyChanges(
      [...missingDependencies(module), module].map((item) => ({ module: item, enabled: true })),
      module,
      true,
    );
    return;
  }
  pendingDisable.value = {
    module,
    dependents: activeDependents(module.code).map((item) => item.name),
  };
}

function confirmDisable() {
  const pending = pendingDisable.value;
  if (!pending) return;
  pendingDisable.value = null;
  void applyChanges(
    [...activeDependents(pending.module.code), pending.module].map((item) => ({
      module: item,
      enabled: false,
    })),
    pending.module,
    false,
  );
}

/** Aplica los cambios en orden (el backend exige dependencias coherentes). */
async function applyChanges(
  changes: { module: ModuleManifest; enabled: boolean }[],
  target: ModuleManifest,
  enabled: boolean,
) {
  savingCode.value = target.code;
  error.value = null;
  let failure: string | null = null;
  try {
    for (const change of changes) {
      await moduleService.setModule(change.module.code, change.enabled);
    }
    const extra = changes.length - 1;
    toast.success(
      `${target.name} ${enabled ? 'activado' : 'desactivado'}${
        extra > 0 ? ` (y ${extra} ${extra === 1 ? 'módulo relacionado' : 'módulos relacionados'})` : ''
      }`,
    );
  } catch (err) {
    failure = apiErrorMessage(err, 'No se pudo actualizar el módulo');
  } finally {
    savingCode.value = null;
    // Se recarga también si falló: algún cambio en cascada pudo haberse aplicado.
    await refresh();
    if (failure) error.value = failure;
  }
}

async function assignPlan(payload: ChangePlanPayload) {
  if (!companyId.value) return;

  assigningPlan.value = true;
  error.value = null;
  try {
    await planAdminService.assignSubscription(companyId.value, payload);
    const name = plans.value.find((plan) => plan.code === payload.planCode)?.name ?? payload.planCode;
    toast.success(`Plan ${name} asignado`);
    isChangePlanOpen.value = false;
    await refresh();
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo asignar el plan');
    isChangePlanOpen.value = false;
  } finally {
    assigningPlan.value = false;
  }
}

async function openConfig(module: ModuleManifest) {
  configModule.value = module;
  configText.value = '{}';
  configError.value = null;
  isLoadingConfig.value = true;
  try {
    const response = await moduleService.getModuleConfig(module.code);
    configText.value = JSON.stringify(response.data ?? {}, null, 2);
  } catch (err) {
    configError.value = apiErrorMessage(err, 'No se pudo cargar la configuración');
  } finally {
    isLoadingConfig.value = false;
  }
}

async function saveConfig() {
  if (!configModule.value) return;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(configText.value);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('La configuración debe ser un objeto JSON, por ejemplo {"clave": "valor"}');
    }
  } catch (err) {
    configError.value = (err as Error).message || 'JSON inválido';
    return;
  }

  isSavingConfig.value = true;
  configError.value = null;
  try {
    await moduleService.setModuleConfig(configModule.value.code, parsed);
    toast.success('Ajustes del módulo guardados');
    configModule.value = null;
  } catch (err) {
    configError.value = apiErrorMessage(err, 'No se pudo guardar la configuración');
  } finally {
    isSavingConfig.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.modules-admin-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.inline-link {
  font-size: var(--text-sm);
  color: var(--primary);
}

/* Plan actual */
.subscription {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.subscription-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.subscription-label {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.subscription-plan {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--text-main);
}

.subscription-meta {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.subscription-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-2);
}

/* Filtros */
.modules-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.filter-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
}

.filter-tab {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border: 0;
  border-radius: calc(var(--radius) - 2px);
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.filter-tab:hover {
  color: var(--text-main);
  background: var(--bg-hover);
}

.filter-tab.is-active {
  color: var(--text-main);
  font-weight: 600;
  background: var(--primary-active, var(--bg-hover));
}

.filter-tab:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.filter-count {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.modules-search {
  flex: 1;
  max-width: 320px;
}

/* Grupos y tarjetas */
.module-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.module-group-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--border);
}

.module-group-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.module-group-description {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.module-group-count {
  font-size: var(--text-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

.modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--space-4);
}

.module-card {
  display: flex;
  flex-direction: column;
}

.module-card.state-not_in_plan {
  border-style: dashed;
}

.module-card.state-not_in_plan .module-title {
  color: var(--text-muted);
}

.module-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}

.module-title {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--text-main);
}

.module-meta {
  margin: 0 0 var(--space-1);
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.module-hint {
  margin: var(--space-1) 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.module-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: auto;
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}

.module-card-header + .module-footer,
.module-meta + .module-footer,
.module-hint + .module-footer {
  margin-top: var(--space-3);
}

.module-note {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

@media (max-width: 640px) {
  .subscription-actions {
    align-items: flex-start;
  }
}
</style>
