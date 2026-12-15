<template>
  <!--
    Editor de límites del plan en lenguaje natural: cada fila se lee como
    "En <módulo>, <qué> hasta <N> <por mes>; al llegar <bloquear/avisar>".
  -->
  <div class="limits-editor">
    <p v-if="rows.length === 0" class="limits-empty">
      Sin límites: las empresas con este plan usan los módulos sin tope.
    </p>

    <div v-for="(row, index) in rows" :key="row.key" class="limit-card">
      <div class="limit-grid">
        <UiSelect
          :model-value="row.moduleCode"
          label="Módulo"
          :options="moduleOptions"
          :clearable="false"
          :error="errors[index]?.moduleCode ?? null"
          @update:model-value="(value) => update(index, { moduleCode: String(value) })"
        />
        <UiSelect
          :model-value="featureSelectValue(row)"
          label="Qué se limita"
          :options="featureOptions()"
          :clearable="false"
          @update:model-value="(value) => selectFeature(index, String(value))"
        />
        <UiInput
          v-if="isCustomFeature(row)"
          :model-value="row.featureCode"
          label="Código del límite"
          placeholder="ej. max_reports"
          hint="Debe coincidir con el código que usa el módulo al contar."
          :error="errors[index]?.featureCode ?? null"
          @update:model-value="(value: string) => update(index, { featureCode: value })"
        />
        <UiSelect
          :model-value="row.counting"
          label="Se cuenta"
          :options="countingOptions"
          :clearable="false"
          @update:model-value="(value) => update(index, { counting: value as LimitCounting })"
        />
        <div class="limit-amount">
          <UiInput
            :model-value="String(row.value ?? '')"
            label="Cantidad máxima"
            type="number"
            :disabled="row.unlimited"
            :placeholder="row.unlimited ? 'Ilimitado' : '0'"
            :error="errors[index]?.value ?? null"
            @update:model-value="(value) => update(index, { value })"
          />
          <UiSwitch
            :model-value="row.unlimited"
            label="Ilimitado"
            @update:model-value="(value: boolean) => update(index, { unlimited: value })"
          />
        </div>
        <UiSelect
          :model-value="row.isHard ? 'block' : 'warn'"
          label="Al llegar al límite"
          :options="enforcementOptions"
          :clearable="false"
          :disabled="row.unlimited"
          @update:model-value="(value) => update(index, { isHard: value === 'block' })"
        />
      </div>

      <div class="limit-footer">
        <p class="limit-sentence">
          {{ sentence(row) }}
          <span class="limit-hint">{{ countingHint(row.counting) }}</span>
        </p>
        <UiButton
          variant="ghost"
          size="sm"
          width="auto"
          type="button"
          :aria-label="`Quitar límite ${index + 1}`"
          @click="remove(index)"
        >
          <IconTrash :size="14" /> Quitar
        </UiButton>
      </div>
      <p v-if="errors[index]?.duplicate" class="limit-error" role="alert">
        {{ errors[index]?.duplicate }}
      </p>
    </div>

    <UiButton
      variant="outline"
      width="auto"
      type="button"
      :disabled="moduleOptions.length === 0"
      @click="add"
    >
      <IconPlus :size="14" /> Agregar límite
    </UiButton>
    <p v-if="moduleOptions.length === 0" class="limits-empty">
      Primero elige los módulos del plan.
    </p>
  </div>
</template>

<script setup lang="ts">
import UiSelect from '@/components/ui/UiSelect.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { IconPlus, IconTrash } from '@tabler/icons-vue';
import {
  countingToLimit,
  describeLimit,
  FEATURE_LABELS,
  LIMIT_COUNTING_OPTIONS,
  type LimitCounting,
} from '@/utils/plan-format';
import type { LimitDraft, LimitDraftErrors } from './plan-limits';

const props = defineProps<{
  moduleOptions: { label: string; value: string }[];
  errors: LimitDraftErrors[];
}>();

const rows = defineModel<LimitDraft[]>({ required: true });

const CUSTOM = '__custom__';

const countingOptions = LIMIT_COUNTING_OPTIONS.map(({ value, label }) => ({ value, label }));
const enforcementOptions = [
  { value: 'block', label: 'Bloquear nuevos registros' },
  { value: 'warn', label: 'Solo avisar' },
];

function isCustomFeature(row: LimitDraft): boolean {
  return row.customFeature || (row.featureCode !== '' && !(row.featureCode in FEATURE_LABELS));
}

function featureSelectValue(row: LimitDraft): string {
  return isCustomFeature(row) ? CUSTOM : row.featureCode;
}

function featureOptions() {
  return [
    ...Object.entries(FEATURE_LABELS).map(([code, label]) => ({
      value: code,
      label: `${label} (${code})`,
    })),
    { value: CUSTOM, label: 'Otro (escribir código)…' },
  ];
}

function update(index: number, patch: Partial<LimitDraft>) {
  rows.value = rows.value.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

function selectFeature(index: number, value: string) {
  if (value === CUSTOM) {
    update(index, { customFeature: true, featureCode: '' });
  } else {
    update(index, { customFeature: false, featureCode: value });
  }
}

let nextKey = 0;
function add() {
  rows.value = [
    ...rows.value,
    {
      key: `new-${Date.now()}-${nextKey++}`,
      moduleCode: props.moduleOptions[0]?.value ?? '',
      featureCode: 'create',
      customFeature: false,
      counting: 'month',
      value: '',
      unlimited: false,
      isHard: true,
    },
  ];
}

function remove(index: number) {
  rows.value = rows.value.filter((_, i) => i !== index);
}

function moduleLabel(code: string): string {
  return props.moduleOptions.find((option) => option.value === code)?.label ?? code;
}

function sentence(row: LimitDraft): string {
  const value = row.unlimited || String(row.value ?? '').trim() === '' ? null : Number(row.value);
  if (!row.featureCode) return `${moduleLabel(row.moduleCode)} · elige qué se limita.`;
  return `${describeLimit(
    {
      moduleCode: row.moduleCode,
      featureCode: row.featureCode,
      limitValue: Number.isFinite(value) ? value : null,
      isHard: row.isHard,
      ...countingToLimit(row.counting),
    },
    moduleLabel(row.moduleCode),
    { withEnforcement: true },
  )}.`;
}

function countingHint(counting: LimitCounting): string {
  return LIMIT_COUNTING_OPTIONS.find((option) => option.value === counting)?.hint ?? '';
}
</script>

<style scoped>
.limits-editor {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}

.limits-empty {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.limit-card {
  align-self: stretch;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
}

.limit-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: var(--space-3);
  align-items: end;
}

.limit-amount {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
}

.limit-amount > :first-child {
  flex: 1;
  min-width: 0;
}

.limit-amount :deep(.ui-switch) {
  padding-bottom: var(--space-2);
}

.limit-footer {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px dashed var(--border);
}

.limit-sentence {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-main);
}

.limit-hint {
  display: block;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.limit-error {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--color-danger-text);
}
</style>
