<template>
  <AuthenticatedLayout>
    <div class="plans-admin-container">
      <UiPageHeader
        title="Catálogo de planes"
        subtitle="Los planes agrupan módulos, límites de uso y precio. Se crean aquí y se asignan a cada empresa."
      >
        <template #actions>
          <UiButton width="auto" @click="openEditor('create')">
            <IconPlus :size="16" /> Nuevo plan
          </UiButton>
        </template>
      </UiPageHeader>

      <UiAlert type="info">
        Para cambiar el plan de <strong>{{ company?.name ?? 'una empresa' }}</strong>, ve a
        <router-link :to="companyPath('/modules')" class="inline-link">Plan y módulos de la empresa</router-link>.
      </UiAlert>

      <UiAlert v-if="error" type="error">
        {{ error }}
        <UiButton size="sm" variant="ghost" width="auto" @click="load">Reintentar</UiButton>
      </UiAlert>

      <div class="plans-toolbar">
        <UiSearchInput v-model="search" placeholder="Buscar plan o módulo" class="plans-search" />
        <UiSwitch v-model="showInactive" :label="`Mostrar no disponibles (${inactiveCount})`" />
      </div>

      <div v-if="isLoading" class="plans-grid" aria-hidden="true">
        <UiCard v-for="n in 3" :key="n">
          <UiSkeleton variant="title" width="60%" />
          <UiSkeleton variant="text" width="90%" />
          <UiSkeleton variant="text" width="40%" />
        </UiCard>
      </div>

      <UiEmptyState
        v-else-if="plans.length === 0 && !error"
        title="Sin planes"
        description="Crea el primer plan para asignarlo a una empresa."
      >
        <template #action>
          <UiButton width="auto" @click="openEditor('create')">Crear plan</UiButton>
        </template>
      </UiEmptyState>

      <UiEmptyState
        v-else-if="visiblePlans.length === 0 && !error"
        title="Sin resultados"
        description="Ningún plan coincide con la búsqueda."
      />

      <div v-else class="plans-grid">
        <UiCard
          v-for="plan in visiblePlans"
          :key="plan.id"
          class="plan-card"
          :class="{ 'is-inactive': !plan.isActive }"
        >
          <template #header>
            <div class="plan-card-header">
              <div class="plan-heading">
                <h3 class="plan-title">{{ plan.name }}</h3>
                <p class="plan-price">{{ formatPlanPrice(plan) }}</p>
              </div>
              <div class="plan-header-actions">
                <UiBadge
                  :variant="plan.isActive ? 'success' : 'neutral'"
                  size="sm"
                  :title="plan.isActive ? 'Se puede asignar a empresas' : 'No se puede asignar a nuevas empresas'"
                >
                  {{ plan.isActive ? 'Disponible' : 'No disponible' }}
                </UiBadge>
                <UiActionMenu label="Acciones del plan" :trigger-label="`Acciones para ${plan.name}`">
                  <UiDropdownItem @click="openEditor('edit', plan)">
                    <IconPencil :size="14" />
                    <span>Editar</span>
                  </UiDropdownItem>
                  <UiDropdownItem @click="openEditor('duplicate', plan)">
                    <IconCopy :size="14" />
                    <span>Duplicar</span>
                  </UiDropdownItem>
                  <UiDropdownItem @click="toggleActive(plan)">
                    <component :is="plan.isActive ? IconEyeOff : IconEye" :size="14" />
                    <span>{{ plan.isActive ? 'Marcar no disponible' : 'Marcar disponible' }}</span>
                  </UiDropdownItem>
                </UiActionMenu>
              </div>
            </div>
          </template>

          <ul class="plan-facts">
            <li>
              <IconClock :size="14" aria-hidden="true" />
              {{ trialText(plan.trialDays) }}
            </li>
            <li>
              <IconBuilding :size="14" aria-hidden="true" />
              {{ companiesLabel(plan) }}
            </li>
          </ul>

          <div class="plan-block">
            <h4 class="plan-block-title">Incluye</h4>
            <ul v-if="businessModules(plan).length > 0" class="chip-list">
              <li v-for="module in businessModules(plan)" :key="module.code" class="chip" :title="module.code">
                {{ module.name }}
              </li>
            </ul>
            <p v-else class="muted">Solo los módulos de plataforma.</p>
            <p class="muted plan-core-note">Siempre: equipo, roles, sedes, ajustes y auditoría.</p>
          </div>

          <div class="plan-block">
            <h4 class="plan-block-title">Límites de uso</h4>
            <ul v-if="plan.limits.length > 0" class="limit-list">
              <li
                v-for="limit in plan.limits"
                :key="`${limit.moduleCode}.${limit.featureCode}`"
                :title="`${limit.moduleCode}.${limit.featureCode}`"
              >
                {{ describeLimit(limit, moduleName(limit.moduleCode), { withEnforcement: true }) }}
              </li>
            </ul>
            <p v-else class="muted">Sin límites: uso ilimitado.</p>
          </div>

          <div class="plan-actions">
            <UiButton variant="outline" size="sm" width="auto" @click="openEditor('edit', plan)">
              <IconPencil :size="14" /> Editar plan
            </UiButton>
          </div>
        </UiCard>
      </div>

      <PlanEditorModal
        v-model="isEditorOpen"
        :mode="editorMode"
        :plan="editorPlan"
        :catalog="catalog"
        :existing-codes="plans.map((plan) => plan.code)"
        @saved="onSaved"
      />
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ModuleManifest, PlanRecord } from '@saas/shared';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiSearchInput from '@/components/ui/UiSearchInput.vue';
import UiActionMenu from '@/components/ui/UiActionMenu.vue';
import UiDropdownItem from '@/components/ui/UiDropdownItem.vue';
import PlanEditorModal, { type PlanEditorMode } from '@/components/features/plans/PlanEditorModal.vue';
import {
  IconBuilding,
  IconClock,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconPencil,
  IconPlus,
} from '@tabler/icons-vue';
import { planAdminService } from '@/services/plan-admin.service';
import { moduleService } from '@/services/module.service';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { describeLimit, formatPlanPrice, trialText } from '@/utils/plan-format';

const toast = useToast();
const { company, companyPath } = useCompanyPath();

const plans = ref<PlanRecord[]>([]);
const catalog = ref<ModuleManifest[]>([]);
const isLoading = ref(true);
const error = ref<string | null>(null);
const search = ref('');
const showInactive = ref(true);

const isEditorOpen = ref(false);
const editorMode = ref<PlanEditorMode>('create');
const editorPlan = ref<PlanRecord | null>(null);

const inactiveCount = computed(() => plans.value.filter((plan) => !plan.isActive).length);

/** Disponibles primero, luego por precio y nombre. */
const visiblePlans = computed(() => {
  const term = search.value.trim().toLowerCase();
  return plans.value
    .filter((plan) => showInactive.value || plan.isActive)
    .filter((plan) => {
      if (!term) return true;
      const haystack = [plan.name, plan.code, ...businessModules(plan).map((module) => module.name)]
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    })
    .sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        a.price - b.price ||
        a.name.localeCompare(b.name, 'es'),
    );
});

function moduleName(code: string): string {
  return catalog.value.find((module) => module.code === code)?.name ?? code;
}

/** Módulos de negocio del plan, en el orden del catálogo. */
function businessModules(plan: PlanRecord): ModuleManifest[] {
  const included = new Set(plan.modules);
  return catalog.value.filter((module) => !module.isCore && included.has(module.code));
}

function companiesLabel(plan: PlanRecord): string {
  const count = plan.companiesCount ?? 0;
  if (count === 0) return 'Ninguna empresa lo usa';
  return count === 1 ? '1 empresa lo usa' : `${count} empresas lo usan`;
}

async function load() {
  isLoading.value = true;
  error.value = null;
  try {
    const [plansResponse, catalogResponse] = await Promise.all([
      planAdminService.list(),
      moduleService.getCatalog(),
    ]);
    plans.value = plansResponse.data;
    catalog.value = catalogResponse.data;
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudieron cargar los planes');
  } finally {
    isLoading.value = false;
  }
}

function openEditor(mode: PlanEditorMode, plan: PlanRecord | null = null) {
  editorMode.value = mode;
  editorPlan.value = plan;
  isEditorOpen.value = true;
}

async function onSaved() {
  toast.success(
    editorMode.value === 'edit' ? 'Plan actualizado' : editorMode.value === 'duplicate' ? 'Plan duplicado' : 'Plan creado',
  );
  await load();
}

async function toggleActive(plan: PlanRecord) {
  try {
    await planAdminService.update(plan.id, { isActive: !plan.isActive });
    toast.success(plan.isActive ? `${plan.name} ya no se puede asignar` : `${plan.name} disponible`);
    await load();
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo actualizar el plan'));
  }
}

onMounted(load);
</script>

<style scoped>
.plans-admin-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.inline-link {
  color: var(--primary);
}

.plans-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.plans-search {
  flex: 1;
  max-width: 360px;
}

.plans-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: var(--space-4);
}

.plan-card {
  display: flex;
  flex-direction: column;
}

.plan-card.is-inactive {
  opacity: 0.7;
}

.plan-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.plan-heading {
  min-width: 0;
}

.plan-header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.plan-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.plan-price {
  margin: var(--space-1) 0 0;
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--text-main);
  font-variant-numeric: tabular-nums;
}

.plan-facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.plan-facts li {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.plan-block + .plan-block {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}

.plan-block-title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.chip {
  padding: 2px var(--space-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: var(--text-sm);
  color: var(--text-main);
}

.plan-core-note {
  margin-top: var(--space-2);
  font-size: var(--text-xs);
}

.limit-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding-left: var(--space-4);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.muted {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.plan-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: auto;
  padding-top: var(--space-4);
}
</style>
