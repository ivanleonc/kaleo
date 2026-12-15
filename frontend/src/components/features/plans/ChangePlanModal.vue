<template>
  <!--
    Cambiar el plan de una empresa: se elige entre tarjetas comparables y se
    ve qué módulos gana o pierde antes de confirmar.
  -->
  <UiFormModal
    v-model="open"
    :title="`Cambiar plan de ${companyName}`"
    description="El plan define qué módulos puede usar la empresa y sus límites."
    size="large"
    :submit-label="submitLabel"
    :loading="loading"
    :dirty="selected !== currentPlanCode"
    @submit="submit"
  >
    <div class="plan-options" role="radiogroup" aria-label="Planes disponibles">
      <label
        v-for="plan in options"
        :key="plan.code"
        class="plan-option"
        :class="{ 'is-selected': selected === plan.code }"
      >
        <input v-model="selected" type="radio" name="plan" :value="plan.code" class="sr-only" />
        <span class="plan-option-head">
          <strong>{{ plan.name }}</strong>
          <UiBadge v-if="plan.code === currentPlanCode" size="sm" variant="info">Actual</UiBadge>
          <UiBadge v-else-if="!plan.isActive" size="sm" variant="neutral">No disponible</UiBadge>
        </span>
        <span class="plan-option-price">{{ formatPlanPrice(plan) }}</span>
        <span class="plan-option-modules">
          {{ businessNames(plan).join(' · ') || 'Solo plataforma' }}
        </span>
      </label>
    </div>

    <div v-if="diff && selected !== currentPlanCode" class="plan-diff" aria-live="polite">
      <p v-if="diff.added.length > 0" class="diff-added">
        <IconCirclePlus :size="16" aria-hidden="true" />
        <span><strong>Gana:</strong> {{ diff.added.join(', ') }}</span>
      </p>
      <p v-if="diff.removed.length > 0" class="diff-removed">
        <IconCircleMinus :size="16" aria-hidden="true" />
        <span>
          <strong>Pierde:</strong> {{ diff.removed.join(', ') }}.
          Los datos se conservan y vuelven a verse si se reactiva.
        </span>
      </p>
      <p v-if="diff.added.length === 0 && diff.removed.length === 0" class="muted">
        Incluye los mismos módulos de negocio; cambian precio o límites.
      </p>
    </div>

    <UiFormSection title="Inicio" description="Cómo empieza la empresa con el plan elegido.">
      <div class="start-options">
        <UiSwitch v-model="asTrial" label="Empezar con periodo de prueba" />
        <UiInput
          v-if="asTrial"
          v-model="trialDays"
          label="Días de prueba"
          type="number"
          :error="trialError"
        />
      </div>
    </UiFormSection>
  </UiFormModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ModuleManifest, PlanRecord } from '@saas/shared';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiFormSection from '@/components/ui/UiFormSection.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiInput from '@/components/ui/UiInput.vue';
import { IconCircleMinus, IconCirclePlus } from '@tabler/icons-vue';
import { formatPlanPrice } from '@/utils/plan-format';

export interface ChangePlanPayload {
  planCode: string;
  status: 'active' | 'trialing';
  trialDays?: number;
}

const props = defineProps<{
  plans: PlanRecord[];
  catalog: ModuleManifest[];
  currentPlanCode: string | null;
  companyName: string;
  loading?: boolean;
}>();

const emit = defineEmits<{ confirm: [payload: ChangePlanPayload] }>();
const open = defineModel<boolean>({ required: true });

const selected = ref('');
const asTrial = ref(false);
const trialDays = ref('14');
const submitted = ref(false);

/** Disponibles + el actual (aunque ya no esté disponible), de menor a mayor precio. */
const options = computed(() =>
  props.plans
    .filter((plan) => plan.isActive || plan.code === props.currentPlanCode)
    .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, 'es')),
);

const selectedPlan = computed(() => props.plans.find((plan) => plan.code === selected.value));

const submitLabel = computed(() =>
  selected.value === props.currentPlanCode ? 'Renovar plan actual' : `Cambiar a ${selectedPlan.value?.name ?? 'plan'}`,
);

function businessCodes(plan: PlanRecord | undefined): Set<string> {
  const core = new Set(props.catalog.filter((module) => module.isCore).map((module) => module.code));
  return new Set((plan?.modules ?? []).filter((code) => !core.has(code) && !code.startsWith('core.')));
}

function moduleName(code: string): string {
  return props.catalog.find((module) => module.code === code)?.name ?? code;
}

function businessNames(plan: PlanRecord): string[] {
  return [...businessCodes(plan)].map(moduleName).sort((a, b) => a.localeCompare(b, 'es'));
}

const diff = computed(() => {
  if (!selectedPlan.value) return null;
  const current = businessCodes(props.plans.find((plan) => plan.code === props.currentPlanCode));
  const next = businessCodes(selectedPlan.value);
  return {
    added: [...next].filter((code) => !current.has(code)).map(moduleName),
    removed: [...current].filter((code) => !next.has(code)).map(moduleName),
  };
});

const trialError = computed(() => {
  if (!submitted.value || !asTrial.value) return null;
  const days = Number(trialDays.value);
  return Number.isInteger(days) && days > 0 ? null : 'Escribe un número de días mayor a 0';
});

watch(open, (value) => {
  if (!value) return;
  selected.value = props.currentPlanCode ?? options.value[0]?.code ?? '';
  asTrial.value = false;
  submitted.value = false;
});

watch(selected, () => {
  trialDays.value = String(selectedPlan.value?.trialDays || 14);
});

function submit() {
  submitted.value = true;
  if (!selected.value || trialError.value) return;
  emit('confirm', {
    planCode: selected.value,
    status: asTrial.value ? 'trialing' : 'active',
    ...(asTrial.value ? { trialDays: Number(trialDays.value) } : {}),
  });
}
</script>

<style scoped>
.plan-options {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
}

.plan-option {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

.plan-option:hover {
  background: var(--bg-hover);
}

.plan-option.is-selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary);
  background: var(--primary-active, var(--bg-hover));
}

.plan-option:focus-within {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.plan-option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--text-main);
}

.plan-option-price {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.plan-option-modules {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.plan-diff {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.plan-diff p {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin: 0;
}

.diff-added svg {
  color: var(--color-success, var(--primary));
  flex-shrink: 0;
  margin-top: 2px;
}

.diff-removed svg {
  color: var(--color-danger);
  flex-shrink: 0;
  margin-top: 2px;
}

.muted {
  color: var(--text-muted);
}

.start-options {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-4);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
