<template>
  <!--
    Editor único de un plan: datos, módulos y límites en pestañas, con un solo
    "Guardar". Reemplaza los tres modales separados anteriores.
  -->
  <UiFormModal
    v-model="open"
    :title="title"
    :description="description"
    size="large"
    :confirm-on-dirty="true"
    :dirty="isDirty"
    :submit-label="mode === 'edit' ? 'Guardar cambios' : 'Crear plan'"
    :loading="saving"
    :footer-hint="footerHint"
    @submit="submit"
  >
    <UiAlert v-if="error" type="error">{{ error }}</UiAlert>
    <UiAlert v-if="mode === 'edit' && (plan?.companiesCount ?? 0) > 0" type="warning">
      {{ companiesText }} usan este plan: los cambios en módulos y límites les aplican de inmediato.
    </UiAlert>

    <UiTabs
      v-model="tab"
      :tabs="tabs"
      group-label="Secciones del plan"
      variant="pills"
      panel-id-prefix="plan-editor"
    />

    <!-- DATOS -->
    <div
      v-show="tab === 'info'"
      id="plan-editor-panel-info"
      role="tabpanel"
      aria-labelledby="plan-editor-tab-info"
      class="editor-panel"
    >
      <UiFormSection title="Identificación" description="Cómo se llama el plan y cómo lo reconoce el sistema.">
        <div class="form-grid">
          <UiInput
            v-model="form.name"
            label="Nombre"
            placeholder="Ej. Energía Pro"
            required
            :error="fieldErrors.name"
          />
          <UiInput
            v-model="form.code"
            label="Código interno"
            :disabled="mode === 'edit'"
            :hint="mode === 'edit' ? 'No se puede cambiar: lo usan suscripciones e integraciones.' : 'Se genera a partir del nombre.'"
            :error="fieldErrors.code"
            @update:model-value="codeTouched = true"
          />
        </div>
      </UiFormSection>

      <UiFormSection title="Precio y prueba" description="Lo que paga la empresa y cuántos días puede probarlo.">
        <div class="form-grid">
          <UiInput
            v-model="form.price"
            label="Precio"
            type="number"
            hint="0 = gratis"
            :error="fieldErrors.price"
          />
          <UiSelect v-model="form.currencyCode" label="Moneda" :options="CURRENCY_OPTIONS" :clearable="false" />
          <UiSelect
            v-model="form.billingInterval"
            label="Se cobra"
            :options="intervalOptions"
            :clearable="false"
          />
          <UiInput
            v-model="form.trialDays"
            label="Días de prueba"
            type="number"
            hint="0 = sin periodo de prueba"
            :error="fieldErrors.trialDays"
          />
        </div>
        <p class="price-preview">
          Se mostrará como <strong>{{ pricePreview }}</strong> · {{ trialPreview }}
        </p>
      </UiFormSection>

      <UiFormSection title="Disponibilidad">
        <UiSwitch v-model="form.isActive" label="Disponible para asignar a empresas" />
        <p class="field-help">
          Si lo desactivas, las empresas que ya lo tienen lo conservan, pero no se puede asignar a nuevas.
        </p>
      </UiFormSection>
    </div>

    <!-- MÓDULOS -->
    <div
      v-show="tab === 'modules'"
      id="plan-editor-panel-modules"
      role="tabpanel"
      aria-labelledby="plan-editor-tab-modules"
      class="editor-panel"
    >
      <p class="field-help">
        Elige qué módulos de negocio incluye. Al marcar uno se agregan los que necesita; al quitarlo se
        quitan los que dependen de él. Los módulos de plataforma (equipo, roles, ajustes…) siempre están
        incluidos.
      </p>
      <p v-if="cascadeNotice" class="cascade-notice" role="status">{{ cascadeNotice }}</p>

      <fieldset v-for="group in businessGroups" :key="group.key" class="module-fieldset">
        <legend class="module-legend">{{ group.label }}</legend>
        <label
          v-for="module in group.modules"
          :key="module.code"
          class="module-option"
          :class="{ 'is-checked': selectedModules.includes(module.code) }"
        >
          <input
            type="checkbox"
            :checked="selectedModules.includes(module.code)"
            @change="toggleModule(module.code, ($event.target as HTMLInputElement).checked)"
          />
          <span class="module-option-copy">
            <strong>{{ module.name }}</strong>
            <small v-if="module.dependsOn.length > 0">Requiere {{ dependencyNames(module) }}</small>
          </span>
        </label>
      </fieldset>
      <p v-if="businessGroups.length === 0" class="field-help">No hay módulos de negocio registrados.</p>
    </div>

    <!-- LÍMITES -->
    <div
      v-show="tab === 'limits'"
      id="plan-editor-panel-limits"
      role="tabpanel"
      aria-labelledby="plan-editor-tab-limits"
      class="editor-panel"
    >
      <p class="field-help">
        Topes de uso por módulo. Solo tienen efecto en los módulos que cuentan su uso (hoy: análisis de
        Analítica con el código <code>create</code>).
      </p>
      <PlanLimitsEditor v-model="limitDrafts" :module-options="limitModuleOptions" :errors="limitErrors" />
    </div>
  </UiFormModal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { ModuleManifest, PlanRecord } from '@saas/shared';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiFormSection from '@/components/ui/UiFormSection.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import PlanLimitsEditor from './PlanLimitsEditor.vue';
import { hasErrors, toDrafts, toLimitInputs, validateDrafts, type LimitDraft, type LimitDraftErrors } from './plan-limits';
import { planAdminService } from '@/services/plan-admin.service';
import { useDirtyForm } from '@/composables/useDirtyForm';
import { apiErrorMessage } from '@/utils/error';
import { groupModules } from '@/utils/module-catalog';
import { cascadeOf, toggleModuleSelection } from '@/utils/module-dependencies';
import { CURRENCY_OPTIONS } from '@/utils/regional';
import { formatPlanPrice, PLAN_CODE_PATTERN, planCodeFromName, trialText } from '@/utils/plan-format';
import type { UiTabItem } from '@/types/ui';

export type PlanEditorMode = 'create' | 'edit' | 'duplicate';

const props = defineProps<{
  mode: PlanEditorMode;
  /** Plan a editar o a duplicar. */
  plan: PlanRecord | null;
  catalog: ModuleManifest[];
  /** Códigos ya usados, para avisar antes de enviar. */
  existingCodes: string[];
}>();

const emit = defineEmits<{ saved: [plan: PlanRecord | null] }>();
const open = defineModel<boolean>({ required: true });

type Tab = 'info' | 'modules' | 'limits';
const tab = ref<Tab>('info');
const saving = ref(false);
const error = ref<string | null>(null);
const codeTouched = ref(false);
const submitted = ref(false);
const cascadeNotice = ref('');

const form = reactive({
  name: '',
  code: '',
  price: '0',
  currencyCode: 'COP',
  billingInterval: 'month' as 'month' | 'year',
  trialDays: '0',
  isActive: true,
});
const selectedModules = ref<string[]>([]);
const limitDrafts = ref<LimitDraft[]>([]);

const intervalOptions = [
  { label: 'Cada mes', value: 'month' },
  { label: 'Cada año', value: 'year' },
];

const { isDirty, capture } = useDirtyForm(() => ({
  form: { ...form },
  modules: [...selectedModules.value].sort(),
  limits: toLimitInputs(limitDrafts.value),
}));

const title = computed(() => {
  if (props.mode === 'edit') return `Editar plan ${props.plan?.name ?? ''}`.trim();
  if (props.mode === 'duplicate') return 'Duplicar plan';
  return 'Nuevo plan';
});
const description = computed(() =>
  props.mode === 'duplicate'
    ? `Copia de ${props.plan?.name}: ajusta el nombre y lo que cambie.`
    : 'Un plan agrupa módulos, límites de uso y precio. Se asigna a cada empresa.',
);
const companiesText = computed(() => {
  const count = props.plan?.companiesCount ?? 0;
  return count === 1 ? '1 empresa' : `${count} empresas`;
});
const footerHint = computed(() =>
  `${selectedModules.value.length} módulos · ${limitDrafts.value.length} límites`,
);

const tabs = computed<UiTabItem[]>(() => [
  { value: 'info', label: 'Datos' },
  { value: 'modules', label: 'Módulos', count: selectedModules.value.length },
  { value: 'limits', label: 'Límites', count: limitDrafts.value.length },
]);

const businessGroups = computed(() =>
  groupModules(props.catalog.filter((module) => !module.isCore)),
);

function moduleName(code: string): string {
  return props.catalog.find((module) => module.code === code)?.name ?? code;
}

function dependencyNames(module: ModuleManifest): string {
  return module.dependsOn.map(moduleName).join(', ');
}

/** Módulos a los que se les puede poner límite: los elegidos + plataforma. */
const limitModuleOptions = computed(() => {
  const codes = new Set([
    ...selectedModules.value,
    ...props.catalog.filter((module) => module.isCore).map((module) => module.code),
    // Conserva módulos de límites existentes aunque ya no estén en el plan.
    ...limitDrafts.value.map((draft) => draft.moduleCode),
  ]);
  return [...codes]
    .map((code) => ({ value: code, label: moduleName(code) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
});

const allowedLimitModules = computed(
  () =>
    new Set([
      ...selectedModules.value,
      ...props.catalog.filter((module) => module.isCore).map((module) => module.code),
    ]),
);

const pricePreview = computed(() =>
  formatPlanPrice({
    price: Number(form.price) || 0,
    currencyCode: form.currencyCode,
    billingInterval: form.billingInterval,
  }),
);
const trialPreview = computed(() => trialText(Number(form.trialDays) || 0));

const fieldErrors = computed(() => {
  if (!submitted.value) return {} as Record<string, string | null>;
  const errors: Record<string, string | null> = {};
  if (!form.name.trim()) errors.name = 'Escribe un nombre';
  const code = form.code.trim();
  if (props.mode !== 'edit') {
    if (!PLAN_CODE_PATTERN.test(code)) {
      errors.code = 'Empieza con letra; solo minúsculas, números y guion bajo';
    } else if (props.existingCodes.includes(code)) {
      errors.code = 'Ya existe un plan con este código';
    }
  }
  const price = Number(form.price);
  if (!Number.isFinite(price) || price < 0) errors.price = 'Debe ser 0 o más';
  const trial = Number(form.trialDays);
  if (!Number.isInteger(trial) || trial < 0) errors.trialDays = 'Número entero de días (0 o más)';
  return errors;
});

const limitErrors = computed<LimitDraftErrors[]>(() =>
  submitted.value ? validateDrafts(limitDrafts.value, allowedLimitModules.value) : [],
);

function reset() {
  const source = props.plan;
  const copy = props.mode === 'duplicate';
  Object.assign(form, {
    name: source ? (copy ? `${source.name} (copia)` : source.name) : '',
    code: source && !copy ? source.code : '',
    price: String(source?.price ?? 0),
    currencyCode: source?.currencyCode ?? 'COP',
    billingInterval: source?.billingInterval ?? 'month',
    trialDays: String(source?.trialDays ?? 0),
    isActive: source?.isActive ?? true,
  });
  if (copy) form.code = uniqueCode(planCodeFromName(form.name));
  selectedModules.value = (source?.modules ?? []).filter(
    (code) => !props.catalog.find((module) => module.code === code)?.isCore && !code.startsWith('core.'),
  );
  limitDrafts.value = toDrafts(source?.limits ?? []);
  codeTouched.value = false;
  submitted.value = false;
  error.value = null;
  cascadeNotice.value = '';
  tab.value = 'info';
  capture();
}

function uniqueCode(base: string): string {
  if (!base) return '';
  let candidate = base;
  let suffix = 2;
  while (props.existingCodes.includes(candidate)) candidate = `${base}_${suffix++}`;
  return candidate;
}

watch(open, (value) => {
  if (value) reset();
});

watch(
  () => form.name,
  (name) => {
    if (props.mode !== 'edit' && !codeTouched.value) form.code = uniqueCode(planCodeFromName(name));
  },
);

function toggleModule(code: string, checked: boolean) {
  const cascade = cascadeOf(props.catalog, selectedModules.value, code, checked);
  selectedModules.value = toggleModuleSelection(props.catalog, selectedModules.value, code, checked);
  cascadeNotice.value = cascade.length
    ? checked
      ? `También se agregó ${cascade.map(moduleName).join(', ')}, que ${moduleName(code)} necesita.`
      : `También se quitó ${cascade.map(moduleName).join(', ')}, que depende de ${moduleName(code)}.`
    : '';
}

function sameList(a: string[], b: string[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

async function submit() {
  submitted.value = true;
  error.value = null;

  if (Object.keys(fieldErrors.value).length > 0) {
    tab.value = 'info';
    return;
  }
  if (hasErrors(limitErrors.value)) {
    tab.value = 'limits';
    return;
  }

  const base = {
    name: form.name.trim(),
    price: Number(form.price) || 0,
    currencyCode: form.currencyCode,
    billingInterval: form.billingInterval,
    trialDays: Number(form.trialDays) || 0,
    isActive: form.isActive,
  };
  const limits = toLimitInputs(limitDrafts.value);

  saving.value = true;
  try {
    let saved: PlanRecord | null = null;
    if (props.mode === 'edit' && props.plan) {
      saved = (await planAdminService.update(props.plan.id, base)).data;
      const currentBusiness = props.plan.modules.filter((code) => !code.startsWith('core.'));
      if (!sameList(currentBusiness, selectedModules.value)) {
        saved = (await planAdminService.setModules(props.plan.id, selectedModules.value)).data;
      }
      if (JSON.stringify(props.plan.limits) !== JSON.stringify(limits)) {
        saved = (await planAdminService.setLimits(props.plan.id, limits)).data;
      }
    } else {
      saved = (
        await planAdminService.create({
          ...base,
          code: form.code.trim(),
          modules: selectedModules.value,
          limits,
        })
      ).data;
    }
    capture();
    open.value = false;
    emit('saved', saved);
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo guardar el plan');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.editor-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.field-help,
.price-preview {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.price-preview {
  margin-top: var(--space-3);
}

.price-preview strong {
  color: var(--text-main);
}

.cascade-notice {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--bg-hover);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.module-fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-2);
}

.module-legend {
  grid-column: 1 / -1;
  margin-bottom: var(--space-2);
  padding: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.module-option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

.module-option:hover {
  background: var(--bg-hover);
}

.module-option.is-checked {
  border-color: var(--primary);
  background: var(--primary-active, var(--bg-hover));
}

.module-option input {
  margin-top: 3px;
  accent-color: var(--primary);
}

.module-option-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.module-option-copy strong {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-main);
}

.module-option-copy small {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
</style>
