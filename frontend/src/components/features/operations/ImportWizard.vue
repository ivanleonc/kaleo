<template>
  <!--
    Importación guiada en 3 pasos: elegir qué importar → preparar y subir el
    archivo → revisar la vista previa y confirmar. Todo sale del catálogo del
    backend, así que un recurso nuevo aparece aquí sin tocar este componente.
  -->
  <UiCard class="wizard">
    <UiSteps :steps="STEPS" :current="step" label="Pasos de la importación" />

    <!-- PASO 1: recurso -->
    <section v-if="step === 1" class="wizard-step" aria-labelledby="import-step-1">
      <h2 id="import-step-1" class="wizard-title">¿Qué quieres importar?</h2>
      <div v-for="group in groups" :key="group.name" class="resource-group">
        <h3 class="resource-group-title">{{ group.name }}</h3>
        <div class="resource-grid" role="radiogroup" :aria-label="group.name">
          <button
            v-for="resource in group.items"
            :key="resource.key"
            type="button"
            role="radio"
            class="resource-card"
            :class="{ 'is-selected': selectedKey === resource.key }"
            :aria-checked="selectedKey === resource.key"
            @click="selectResource(resource.key)"
          >
            <span class="resource-card-title">{{ resource.label }}</span>
            <span class="resource-card-description">{{ resource.description }}</span>
          </button>
        </div>
      </div>
      <div class="wizard-actions">
        <UiButton width="auto" :disabled="!selected" @click="step = 2">Continuar</UiButton>
      </div>
    </section>

    <!-- PASO 2: archivo -->
    <section v-else-if="step === 2 && selected?.data" class="wizard-step" aria-labelledby="import-step-2">
      <h2 id="import-step-2" class="wizard-title">Prepara el archivo de {{ selected.label.toLowerCase() }}</h2>

      <div class="prepare-grid">
        <div class="prepare-box">
          <h3 class="prepare-title"><IconFileSpreadsheet :size="18" aria-hidden="true" /> Empieza con la plantilla</h3>
          <p class="prepare-text">
            Trae las columnas correctas, listas desplegables, instrucciones y los valores válidos de tu empresa.
          </p>
          <div class="prepare-actions">
            <UiButton variant="outline" size="sm" width="auto" :loading="downloading === 'xlsx'" @click="downloadTemplate('xlsx')">
              <IconDownload :size="14" aria-hidden="true" /> Plantilla Excel
            </UiButton>
            <UiButton variant="ghost" size="sm" width="auto" :loading="downloading === 'csv'" @click="downloadTemplate('csv')">
              CSV
            </UiButton>
          </div>
        </div>
        <div v-if="selected.data.canExport" class="prepare-box">
          <h3 class="prepare-title"><IconPencil :size="18" aria-hidden="true" /> O edita lo que ya tienes</h3>
          <p class="prepare-text">
            Exporta tus {{ selected.label.toLowerCase() }} actuales en el formato de importación, edítalos en Excel
            y súbelos con “Crear y actualizar”.
          </p>
          <div class="prepare-actions">
            <UiButton variant="outline" size="sm" width="auto" :loading="exportingData" @click="exportCurrent">
              <IconTableExport :size="14" aria-hidden="true" /> Exportar datos actuales
            </UiButton>
          </div>
        </div>
      </div>

      <details class="fields">
        <summary>
          Columnas del archivo ({{ importFields.length }}) · Se reconoce un registro existente {{ selected.data.keyHint }}
        </summary>
        <table class="fields-table">
          <thead>
            <tr>
              <th scope="col">Columna</th>
              <th scope="col">Formato</th>
              <th scope="col">Descripción</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="field in importFields" :key="field.key">
              <td>
                <strong>{{ field.header }}</strong>
                <UiBadge v-if="field.required" size="sm" variant="info">Obligatoria</UiBadge>
              </td>
              <td>{{ fieldFormat(field) }}</td>
              <td>
                {{ field.description }}
                <span v-if="field.example" class="field-example">Ej: {{ field.example }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </details>

      <UiAlert v-if="selected.data.importNotice" type="info">{{ selected.data.importNotice }}</UiAlert>

      <fieldset class="modes">
        <legend class="modes-legend">¿Qué hacer con los registros que ya existen?</legend>
        <label
          v-for="mode in selected.data.modes"
          :key="mode"
          class="mode-option"
          :class="{ 'is-selected': importMode === mode }"
        >
          <input v-model="importMode" type="radio" name="import-mode" :value="mode" />
          <span>
            <span class="mode-label">{{ IMPORT_MODE_INFO[mode].label }}</span>
            <span class="mode-description">{{ IMPORT_MODE_INFO[mode].description }}</span>
          </span>
        </label>
      </fieldset>

      <UiFileDropzone
        v-model="file"
        label="Archivo"
        accept=".csv,.xlsx"
        :max-size="10 * 1024 * 1024"
        :hint="`Excel (.xlsx) o CSV · hasta ${selected.data.maxRows.toLocaleString('es-CO')} filas · 10 MB`"
      />

      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <div class="wizard-actions">
        <UiButton variant="ghost" width="auto" @click="step = 1">Atrás</UiButton>
        <UiButton width="auto" :disabled="!file" :loading="checking" @click="review">Revisar archivo</UiButton>
      </div>
    </section>

    <!-- PASO 3: revisión -->
    <section v-else-if="step === 3 && preview && selected" class="wizard-step" aria-labelledby="import-step-3">
      <h2 id="import-step-3" class="wizard-title">Revisa antes de importar</h2>
      <p class="wizard-subtitle">
        {{ preview.fileName }} · {{ plural(preview.totalRows, 'fila', 'filas') }} ·
        {{ IMPORT_MODE_INFO[preview.mode].label }}. Todavía no se ha guardado nada.
      </p>

      <ImportPreviewPanel :preview="preview" />

      <UiAlert v-if="applicable === 0" type="warning">
        Ninguna fila se puede importar. Corrige el archivo o elige otro modo.
      </UiAlert>
      <UiAlert v-else-if="preview.counts.error > 0" type="warning">
        Las {{ plural(preview.counts.error, 'fila con error se omitirá', 'filas con error se omitirán') }}.
        Al terminar podrás descargarlas con el motivo para corregirlas.
      </UiAlert>
      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <div class="wizard-actions">
        <UiButton variant="ghost" width="auto" @click="step = 2">Cambiar archivo</UiButton>
        <UiButton width="auto" :disabled="applicable === 0" :loading="starting" @click="start">
          Importar {{ plural(applicable, 'fila', 'filas') }}
        </UiButton>
      </div>
    </section>
  </UiCard>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IconDownload, IconFileSpreadsheet, IconPencil, IconTableExport } from '@tabler/icons-vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiSteps from '@/components/ui/UiSteps.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiFileDropzone from '@/components/ui/UiFileDropzone.vue';
import ImportPreviewPanel from './ImportPreviewPanel.vue';
import { operationsService } from '@/services/operations.service';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { fieldFormat, IMPORT_MODE_INFO, plural, saveFile } from '@/utils/operations';
import type { ImportMode, ImportPreview, Operation, TransferResource } from '@/types/operation';

const STEPS = [
  { number: 1, label: 'Qué importar' },
  { number: 2, label: 'Archivo' },
  { number: 3, label: 'Revisión' },
] as const;

const props = defineProps<{
  resources: TransferResource[];
  initialResource?: string | null;
}>();

const emit = defineEmits<{
  started: [operation: Operation];
  exported: [operation: Operation];
}>();

const toast = useToast();
const step = ref(1);
const selectedKey = ref<string | null>(null);
const importMode = ref<ImportMode>('create');
const file = ref<File | null>(null);
const preview = ref<ImportPreview | null>(null);
const error = ref<string | null>(null);
const checking = ref(false);
const starting = ref(false);
const exportingData = ref(false);
const downloading = ref<'csv' | 'xlsx' | null>(null);

const importable = computed(() => props.resources.filter((r) => (r.data?.modes.length ?? 0) > 0));

const groups = computed(() => {
  const map = new Map<string, TransferResource[]>();
  for (const resource of importable.value) {
    map.set(resource.group, [...(map.get(resource.group) ?? []), resource]);
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }));
});

const selected = computed(() => importable.value.find((r) => r.key === selectedKey.value) ?? null);
const importFields = computed(() => (selected.value?.data?.fields ?? []).filter((f) => !f.readOnly));
const applicable = computed(() => (preview.value ? preview.value.counts.create + preview.value.counts.update : 0));

function selectResource(key: string) {
  if (selectedKey.value !== key) {
    file.value = null;
    preview.value = null;
  }
  selectedKey.value = key;
  const modes = selected.value?.data?.modes ?? [];
  importMode.value = modes.includes('create') ? 'create' : (modes[0] ?? 'create');
  error.value = null;
}

watch(
  () => [props.initialResource, importable.value.length] as const,
  ([key]) => {
    if (key && importable.value.some((r) => r.key === key) && step.value === 1 && !selectedKey.value) {
      selectResource(key);
      step.value = 2;
    }
  },
  { immediate: true },
);

// Cambiar archivo o modo invalida la revisión anterior.
watch([file, importMode], () => {
  preview.value = null;
  error.value = null;
});

async function downloadTemplate(format: 'csv' | 'xlsx') {
  if (!selected.value) return;
  downloading.value = format;
  try {
    const result = await operationsService.downloadTemplate(selected.value.key, format);
    saveFile(result.blob, result.filename);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo descargar la plantilla'));
  } finally {
    downloading.value = null;
  }
}

async function exportCurrent() {
  if (!selected.value) return;
  exportingData.value = true;
  try {
    const operation = await operationsService.requestExport(selected.value.key, { layout: 'data', format: 'xlsx' });
    toast.success('Estamos preparando el archivo. Lo encontrarás en Historial en unos segundos.');
    emit('exported', operation);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo exportar'));
  } finally {
    exportingData.value = false;
  }
}

async function review() {
  if (!selected.value || !file.value) return;
  checking.value = true;
  error.value = null;
  try {
    preview.value = await operationsService.previewImport(selected.value.key, file.value, importMode.value);
    step.value = 3;
  } catch (err) {
    error.value = apiErrorMessage(err, 'No pudimos leer el archivo');
  } finally {
    checking.value = false;
  }
}

async function start() {
  if (!selected.value || !file.value) return;
  starting.value = true;
  error.value = null;
  try {
    const operation = await operationsService.startImport(selected.value.key, file.value, importMode.value);
    toast.success(`Importación de ${selected.value.label.toLowerCase()} en curso. Te avisaremos al terminar.`);
    emit('started', operation);
    reset();
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo iniciar la importación');
  } finally {
    starting.value = false;
  }
}

function reset() {
  step.value = 1;
  selectedKey.value = null;
  file.value = null;
  preview.value = null;
}
</script>

<style scoped>
.wizard :deep(.ui-card-body),
.wizard {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.wizard-step {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.wizard-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.wizard-subtitle {
  margin: calc(var(--space-2) * -1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.wizard-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.resource-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.resource-group-title {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
}

.resource-card,
.mode-option {
  display: flex;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  cursor: pointer;
}

.resource-card {
  flex-direction: column;
  font: inherit;
  text-align: left;
}

.resource-card:hover,
.mode-option:hover {
  border-color: var(--primary);
}

.resource-card.is-selected,
.mode-option.is-selected {
  border-color: var(--primary);
  background: var(--color-primary-light);
}

.resource-card:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.resource-card-title,
.mode-label {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.resource-card-description,
.mode-description {
  display: block;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.prepare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: var(--space-3);
}

.prepare-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px dashed var(--border);
  border-radius: var(--radius);
}

.prepare-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.prepare-text {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.prepare-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: auto;
}

.fields {
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.fields summary {
  padding: var(--space-3);
  font-size: var(--text-sm);
  color: var(--text-main);
  cursor: pointer;
}

.fields-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.fields-table th {
  padding: var(--space-2) var(--space-3);
  background: var(--bg-app);
  color: var(--text-muted);
  font-size: var(--text-xs);
  text-align: left;
}

.fields-table td {
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--border);
  color: var(--text-main);
  vertical-align: top;
}

.fields-table td:first-child {
  white-space: nowrap;
}

.fields-table td :deep(.ui-badge) {
  margin-left: var(--space-1);
}

.field-example {
  display: block;
  color: var(--text-muted);
  font-size: var(--text-xs);
}

.modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.modes-legend {
  margin-bottom: var(--space-2);
  padding: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.mode-option {
  align-items: flex-start;
}

.mode-option input {
  margin-top: 3px;
  accent-color: var(--primary);
}
</style>
