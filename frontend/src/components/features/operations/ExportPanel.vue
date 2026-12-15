<template>
  <div class="export">
    <!-- Exportación de un recurso -->
    <UiCard>
      <template #header>
        <h2 class="export-title">Exportar un recurso</h2>
        <p class="export-description">Se genera en segundo plano; te avisamos cuando esté listo.</p>
      </template>

      <div v-if="exportable.length" class="export-form">
        <UiSelect
          v-model="resourceKey"
          label="Qué exportar"
          :options="resourceOptions"
          :clearable="false"
        />

        <fieldset v-if="selected" class="layouts">
          <legend class="layouts-legend">Tipo de archivo</legend>
          <label
            v-if="selected.report"
            class="layout-option"
            :class="{ 'is-selected': layout === 'report' }"
          >
            <input v-model="layout" type="radio" name="export-layout" value="report" />
            <span>
              <span class="layout-label">Reporte</span>
              <span class="layout-description">Las columnas de la tabla, con filtros. Para leer o compartir.</span>
            </span>
          </label>
          <label
            v-if="selected.data?.canExport"
            class="layout-option"
            :class="{ 'is-selected': layout === 'data' }"
          >
            <input v-model="layout" type="radio" name="export-layout" value="data" />
            <span>
              <span class="layout-label">Datos para editar y reimportar</span>
              <span class="layout-description">
                Todos los registros en el formato de la plantilla, con instrucciones. Edítalo y vuelve a subirlo.
              </span>
            </span>
          </label>
        </fieldset>

        <div v-if="layout === 'report' && selected?.report?.filters.length" class="filters">
          <template v-for="filter in selected.report.filters" :key="filter.key">
            <UiSelect
              v-if="filter.type === 'select'"
              v-model="filters[filter.key]"
              :label="filter.label"
              :options="filter.options ?? []"
              placeholder="Todos"
            />
            <UiInput
              v-else
              v-model="filters[filter.key]"
              :label="filter.label"
              :type="filter.type === 'date' ? 'date' : 'text'"
            />
          </template>
        </div>

        <details v-if="layout === 'report' && selected?.report" class="columns">
          <summary>
            Columnas: {{ selectedColumns.length === selected.report.columns.length ? 'todas' : `${selectedColumns.length} de ${selected.report.columns.length}` }}
          </summary>
          <div class="columns-list">
            <label v-for="column in selected.report.columns" :key="column.id" class="column-option">
              <input v-model="selectedColumns" type="checkbox" :value="column.id" />
              {{ column.header }}
            </label>
          </div>
        </details>

        <div class="export-footer">
          <div class="formats" role="radiogroup" aria-label="Formato">
            <label v-for="option in FORMATS" :key="option.value" class="format-option">
              <input v-model="format" type="radio" name="export-format" :value="option.value" />
              {{ option.label }}
            </label>
          </div>
          <UiButton
            width="auto"
            :loading="busy === 'resource'"
            :disabled="layout === 'report' && selectedColumns.length === 0"
            @click="exportResource"
          >
            <IconDownload :size="16" aria-hidden="true" /> Generar exportación
          </UiButton>
        </div>
      </div>
      <p v-else class="export-hint">No tienes permisos para exportar información.</p>
    </UiCard>

    <!-- Copia completa -->
    <UiCard v-if="workbookResources.length">
      <template #header>
        <h2 class="export-title">Copia completa</h2>
        <p class="export-description">
          Un Excel con una hoja por recurso, en formato de importación. Sirve como respaldo o para
          migrar tu información; cada hoja se puede volver a importar.
        </p>
      </template>
      <div class="workbook">
        <label v-for="resource in workbookResources" :key="resource.key" class="column-option">
          <input v-model="workbookSelection" type="checkbox" :value="resource.key" />
          {{ resource.label }}
        </label>
      </div>
      <div class="export-footer">
        <span class="export-hint">{{ workbookSelection.length }} de {{ workbookResources.length }} hojas</span>
        <UiButton
          variant="outline"
          width="auto"
          :loading="busy === 'workbook'"
          :disabled="workbookSelection.length === 0"
          @click="exportWorkbook"
        >
          <IconDatabaseExport :size="16" aria-hidden="true" /> Generar copia completa
        </UiButton>
      </div>
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { IconDatabaseExport, IconDownload } from '@tabler/icons-vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { operationsService } from '@/services/operations.service';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import type { ExportLayout, Operation, TransferResource } from '@/types/operation';

const FORMATS = [
  { value: 'xlsx', label: 'Excel' },
  { value: 'csv', label: 'CSV' },
] as const;

const props = defineProps<{
  resources: TransferResource[];
  initialResource?: string | null;
}>();

const emit = defineEmits<{ requested: [operation: Operation] }>();

const toast = useToast();
const busy = ref<'resource' | 'workbook' | null>(null);
const resourceKey = ref<string>('');
const layout = ref<ExportLayout>('report');
const format = ref<'xlsx' | 'csv'>('xlsx');
const filters = reactive<Record<string, string>>({});
const selectedColumns = ref<string[]>([]);
const workbookSelection = ref<string[]>([]);

const exportable = computed(() => props.resources.filter((r) => r.report || r.data?.canExport));
const workbookResources = computed(() => props.resources.filter((r) => r.data?.canExport));
const resourceOptions = computed(() =>
  exportable.value.map((r) => ({ value: r.key, label: `${r.label} · ${r.group}` })),
);
const selected = computed(() => exportable.value.find((r) => r.key === resourceKey.value) ?? null);

watch(
  exportable,
  (list) => {
    if (!list.some((r) => r.key === resourceKey.value)) {
      const initial = list.find((r) => r.key === props.initialResource);
      resourceKey.value = (initial ?? list[0])?.key ?? '';
    }
  },
  { immediate: true },
);

watch(
  workbookResources,
  (list) => {
    workbookSelection.value = list.map((r) => r.key);
  },
  { immediate: true },
);

// Al cambiar de recurso: tipo disponible, filtros vacíos y todas las columnas.
watch(
  selected,
  (resource) => {
    if (!resource) return;
    if (!resource.report) layout.value = 'data';
    else if (!resource.data?.canExport) layout.value = 'report';
    for (const key of Object.keys(filters)) delete filters[key];
    selectedColumns.value = resource.report?.columns.map((c) => c.id) ?? [];
  },
  { immediate: true },
);

async function exportResource() {
  if (!selected.value) return;
  busy.value = 'resource';
  try {
    const isReport = layout.value === 'report';
    const allColumns = selectedColumns.value.length === (selected.value.report?.columns.length ?? 0);
    const operation = await operationsService.requestExport(selected.value.key, {
      layout: layout.value,
      format: format.value,
      filters: isReport ? cleanFilters(filters) : undefined,
      columns: isReport && !allColumns ? selectedColumns.value : undefined,
    });
    toast.success(`Exportación de ${selected.value.label.toLowerCase()} en curso`);
    emit('requested', operation);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo iniciar la exportación'));
  } finally {
    busy.value = null;
  }
}

async function exportWorkbook() {
  busy.value = 'workbook';
  try {
    const operation = await operationsService.requestWorkbook(workbookSelection.value);
    toast.success('Copia completa en preparación');
    emit('requested', operation);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo generar la copia'));
  } finally {
    busy.value = null;
  }
}

function cleanFilters(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === 'string' && value.trim()));
}
</script>

<style scoped>
.export {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--space-4);
  align-items: start;
}

.export-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.export-description,
.export-hint {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.export-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.layouts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.layouts-legend {
  margin-bottom: var(--space-2);
  padding: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.layout-option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}

.layout-option:hover,
.layout-option.is-selected {
  border-color: var(--primary);
}

.layout-option.is-selected {
  background: var(--color-primary-light);
}

.layout-option input,
.format-option input,
.column-option input {
  accent-color: var(--primary);
}

.layout-option input {
  margin-top: 3px;
}

.layout-label {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.layout-description {
  display: block;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-3);
}

.columns {
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.columns summary {
  padding: var(--space-3);
  font-size: var(--text-sm);
  color: var(--text-main);
  cursor: pointer;
}

.columns-list,
.workbook {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--space-2);
}

.columns-list {
  padding: 0 var(--space-3) var(--space-3);
}

.column-option,
.format-option {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-main);
  cursor: pointer;
}

.export-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.export-form .export-footer {
  margin-top: 0;
}

.formats {
  display: flex;
  gap: var(--space-4);
}

@media (max-width: 960px) {
  .export {
    grid-template-columns: 1fr;
  }
}
</style>
