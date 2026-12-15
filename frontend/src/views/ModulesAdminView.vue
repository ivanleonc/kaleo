<template>
  <AuthenticatedLayout>
    <div class="modules-admin-container">
      <UiPageHeader
        title="Módulos de la empresa"
        :subtitle="`Define qué módulos usa ${company?.name ?? 'la empresa activa'}. Los módulos llegan con el plan; aquí activas o desactivas los incluidos.`"
      />

      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <!-- Plan de la empresa: la forma rápida de asignar un paquete de módulos -->
      <UiCard>
        <template #header>
          <div class="section-heading">
            <div>
              <h3 class="section-title">Plan asignado</h3>
              <p class="section-description">
                El plan agrupa los módulos que la empresa puede usar.
                <router-link :to="companyPath('/plans')" class="inline-link">Administrar planes</router-link>
              </p>
            </div>
            <UiBadge v-if="subscription" :variant="subscriptionVariant" size="sm">
              {{ subscription.planName }}
            </UiBadge>
            <UiBadge v-else-if="!isLoading" variant="warning" size="sm">Sin plan</UiBadge>
          </div>
        </template>

        <UiSkeleton v-if="isLoading" variant="text" width="50%" />

        <template v-else>
          <div class="plan-row">
            <UiSelect
              v-model="selectedPlanCode"
              label="Plan"
              :options="planOptions"
              :clearable="false"
            />
            <UiButton
              width="auto"
              :loading="assigningPlan"
              :disabled="!planChanged || savingCode !== null"
              @click="assignPlan"
            >
              Cambiar plan
            </UiButton>
          </div>

          <div v-if="planChanged && planDiff" class="plan-diff" aria-live="polite">
            <p v-if="planDiff.added.length > 0">
              <strong>Se habilitan:</strong> {{ planDiff.added.join(', ') }}
            </p>
            <p v-if="planDiff.removed.length > 0">
              <strong>Dejan de estar disponibles:</strong> {{ planDiff.removed.join(', ') }}
              <span class="muted">(los datos se conservan)</span>
            </p>
            <p v-if="planDiff.added.length === 0 && planDiff.removed.length === 0" class="muted">
              El plan seleccionado incluye los mismos módulos de negocio.
            </p>
          </div>
        </template>
      </UiCard>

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
            :class="{ 'is-unavailable': stateOf(module).kind === 'not_in_plan' }"
          >
            <div class="module-card-header">
              <div>
                <h3 class="module-title">{{ module.name }}</h3>
                <p class="module-code">{{ module.code }}</p>
              </div>
              <UiBadge size="sm" :variant="stateOf(module).variant">
                {{ stateOf(module).label }}
              </UiBadge>
            </div>

            <p v-if="module.dependsOn.length > 0" class="module-meta">
              Requiere: <strong>{{ dependencyNames(module) }}</strong>
            </p>
            <p class="module-meta">
              {{ module.permissions.length }}
              {{ module.permissions.length === 1 ? 'permiso' : 'permisos' }}
              · {{ navCount(module) }} {{ navCount(module) === 1 ? 'pantalla' : 'pantallas' }}
            </p>
            <p v-if="stateOf(module).hint" class="module-hint">{{ stateOf(module).hint }}</p>

            <div class="module-footer">
              <UiSwitch
                v-if="!module.isCore"
                :model-value="stateOf(module).on"
                :disabled="stateOf(module).kind === 'not_in_plan' || savingCode !== null"
                :label="stateOf(module).on ? 'Activo' : 'Inactivo'"
                @update:model-value="(value: boolean) => toggle(module, value)"
              />
              <span v-else class="module-note">Siempre incluido</span>
              <UiButton variant="ghost" size="sm" width="auto" @click="openConfig(module)">
                Configurar
              </UiButton>
            </div>
          </UiCard>
        </div>
      </section>

      <UiFormModal
        v-model="isConfigModalOpen"
        title="Configuración del módulo"
        :description="configModule ? `${configModule.name} · ${configModule.code}` : ''"
        submit-label="Guardar configuración"
        :loading="isSavingConfig"
        @submit="saveConfig"
      >
        <UiAlert v-if="configError" type="error">{{ configError }}</UiAlert>
        <UiTextarea
          v-model="configText"
          label="Configuración JSON"
          :rows="12"
          :disabled="isLoadingConfig || isSavingConfig"
        />
        <p class="config-hint">
          Usa un objeto JSON. La configuración se guarda por empresa y módulo.
        </p>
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
import UiSelect from '@/components/ui/UiSelect.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import { moduleService } from '@/services/module.service';
import { planAdminService } from '@/services/plan-admin.service';
import { useModulesStore } from '@/stores/modules.store';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { groupModules } from '@/utils/module-catalog';
import type { BadgeVariant } from '@/types/ui';

type ModuleStateKind = 'core' | 'enabled' | 'trial' | 'read_only' | 'disabled' | 'not_in_plan';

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
const selectedPlanCode = ref('');
const isLoading = ref(true);
const savingCode = ref<string | null>(null);
const assigningPlan = ref(false);
const error = ref<string | null>(null);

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

const groups = computed(() => groupModules(catalog.value));
const statusByCode = computed(
  () => new Map(available.value.map((module) => [module.code, module.status])),
);
const nameByCode = computed(
  () => new Map(catalog.value.map((module) => [module.code, module.name])),
);

const planOptions = computed(() =>
  plans.value
    .filter((plan) => plan.isActive || plan.code === subscription.value?.planCode)
    .map((plan) => ({ label: plan.name, value: plan.code })),
);
const planChanged = computed(
  () => Boolean(selectedPlanCode.value) && selectedPlanCode.value !== subscription.value?.planCode,
);
const subscriptionVariant = computed<BadgeVariant>(() => {
  const status = subscription.value?.status;
  if (status === 'active') return 'success';
  if (status === 'trialing') return 'info';
  return 'warning';
});

/** Módulos de negocio que gana o pierde la empresa al cambiar de plan. */
const planDiff = computed(() => {
  const target = plans.value.find((plan) => plan.code === selectedPlanCode.value);
  if (!target) return null;
  const current = new Set(
    plans.value.find((plan) => plan.code === subscription.value?.planCode)?.modules ?? [],
  );
  const next = new Set(target.modules);
  const business = catalog.value.filter((module) => !module.isCore);
  return {
    added: business.filter((m) => next.has(m.code) && !current.has(m.code)).map((m) => m.name),
    removed: business.filter((m) => current.has(m.code) && !next.has(m.code)).map((m) => m.name),
  };
});

function stateOf(module: ModuleManifest): ModuleState {
  if (module.isCore) {
    return { kind: 'core', label: 'Plataforma', variant: 'info', on: true };
  }
  const status = statusByCode.value.get(module.code);
  switch (status) {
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
        hint: 'Ya no está en el plan: la empresa conserva la consulta de sus datos.',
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
      return {
        kind: 'not_in_plan',
        label: 'No incluido',
        variant: 'neutral',
        on: false,
        hint: 'Para activarlo, cambia a un plan que lo incluya o agrégalo al plan actual.',
      };
  }
}

function activeCount(list: ModuleManifest[]): number {
  return list.filter((module) => stateOf(module).on).length;
}

function dependencyNames(module: ModuleManifest): string {
  return module.dependsOn.map((code) => nameByCode.value.get(code) ?? code).join(', ');
}

function navCount(module: ModuleManifest): number {
  return module.routes.filter((route) => route.nav && !route.path.includes(':')).length;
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
    selectedPlanCode.value = subscription.value?.planCode ?? '';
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

async function toggle(module: ModuleManifest, next: boolean) {
  if (module.isCore) return;

  savingCode.value = module.code;
  error.value = null;
  try {
    await moduleService.setModule(module.code, next);
    toast.success(next ? `${module.name} activado` : `${module.name} desactivado`);
    await refresh();
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo actualizar el módulo');
  } finally {
    savingCode.value = null;
  }
}

async function assignPlan() {
  if (!companyId.value || !planChanged.value) return;

  assigningPlan.value = true;
  error.value = null;
  try {
    await planAdminService.assignSubscription(companyId.value, {
      planCode: selectedPlanCode.value,
      status: 'active',
    });
    toast.success('Plan asignado');
    await refresh();
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo asignar el plan');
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
      throw new Error('La configuración debe ser un objeto JSON');
    }
  } catch (err) {
    configError.value = (err as Error).message || 'JSON inválido';
    return;
  }

  isSavingConfig.value = true;
  configError.value = null;
  try {
    await moduleService.setModuleConfig(configModule.value.code, parsed);
    toast.success('Configuración del módulo guardada');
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

.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.section-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.section-description {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.inline-link {
  margin-left: var(--space-1);
  color: var(--primary);
}

.plan-row {
  display: grid;
  grid-template-columns: minmax(220px, 360px) auto;
  align-items: end;
  gap: var(--space-3);
}

.plan-diff {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-hover);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.plan-diff p {
  margin: 0;
}

.plan-diff p + p {
  margin-top: var(--space-1);
}

.muted {
  color: var(--text-muted);
}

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

.module-card.is-unavailable {
  opacity: 0.72;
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

.module-code {
  margin: var(--space-1) 0 0;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.module-meta {
  margin: 0 0 var(--space-1);
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.module-hint {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.module-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}

.module-note {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.config-hint {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

@media (max-width: 640px) {
  .plan-row {
    grid-template-columns: 1fr;
  }
}
</style>
