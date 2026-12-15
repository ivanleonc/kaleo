<template>
  <!--
    Resultado de validar un archivo sin escribir nada: cuántas filas se
    crearán, actualizarán, omitirán o tienen errores, qué columnas se
    reconocieron y el detalle por fila (errores primero).
  -->
  <div class="preview">
    <div class="preview-counts" role="group" aria-label="Resumen de la revisión">
      <button
        v-for="item in countItems"
        :key="item.action"
        type="button"
        class="preview-count"
        :class="[`is-${item.action}`, { 'is-selected': filter === item.action }]"
        :aria-pressed="filter === item.action"
        :disabled="item.value === 0"
        @click="toggleFilter(item.action)"
      >
        <span class="preview-count-value">{{ item.value.toLocaleString('es-CO') }}</span>
        <span class="preview-count-label">{{ item.label }}</span>
      </button>
    </div>

    <UiAlert v-if="preview.headers.missingRequired.length" type="error">
      Faltan columnas obligatorias: <strong>{{ preview.headers.missingRequired.join(', ') }}</strong>.
      <template v-if="preview.mode !== 'update'">Sin ellas no se puede crear ningún registro.</template>
    </UiAlert>

    <div v-if="preview.headers.matched.length" class="preview-columns">
      <span class="preview-columns-title">Columnas reconocidas ({{ preview.headers.matched.length }}):</span>
      <span v-for="column in preview.headers.matched" :key="column.field" class="preview-chip">
        {{ column.label }}
      </span>
      <template v-if="preview.headers.unknown.length">
        <span class="preview-columns-title">Se ignorarán:</span>
        <span v-for="column in preview.headers.unknown" :key="column" class="preview-chip is-muted">
          {{ column }}
        </span>
      </template>
    </div>

    <div class="preview-table-wrap">
      <table class="preview-table">
        <caption class="sr-only">Detalle por fila del archivo {{ preview.fileName }}</caption>
        <thead>
          <tr>
            <th scope="col" class="col-row">Fila</th>
            <th scope="col">Registro</th>
            <th scope="col" class="col-action">Resultado</th>
            <th scope="col">Detalle</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in visibleRows" :key="row.row">
            <td class="col-row">{{ row.row }}</td>
            <td class="col-key" :title="row.key">{{ row.key }}</td>
            <td class="col-action">
              <UiBadge size="sm" :variant="labels[row.action].variant">{{ labels[row.action].label }}</UiBadge>
            </td>
            <td>
              <div class="col-detail">
                <span v-if="row.message">{{ row.message }}</span>
                <span v-for="note in row.notes ?? []" :key="note" class="preview-note">{{ note }}</span>
              </div>
            </td>
          </tr>
          <tr v-if="visibleRows.length === 0">
            <td colspan="4" class="preview-empty">No hay filas para mostrar.</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="preview.truncated" class="preview-hint">
      Se muestran las primeras {{ preview.rows.length.toLocaleString('es-CO') }} filas (los errores primero).
      Al terminar podrás descargar todas las filas con problemas.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import type { ImportPreview, ImportRowAction } from '@/types/operation';
import { ACTION_INFO, RESULT_INFO } from '@/utils/operations';

const props = withDefaults(
  defineProps<{
    preview: ImportPreview;
    /** Usa etiquetas en pasado (resultado ya aplicado). */
    applied?: boolean;
  }>(),
  { applied: false },
);

const labels = computed(() => (props.applied ? RESULT_INFO : ACTION_INFO));
const filter = ref<ImportRowAction | null>(null);

const countItems = computed(() =>
  (['create', 'update', 'skip', 'error'] as const).map((action) => ({
    action,
    value: props.preview.counts[action],
    label: {
      create: props.applied ? 'creadas' : 'por crear',
      update: props.applied ? 'actualizadas' : 'por actualizar',
      skip: props.applied ? 'omitidas' : 'se omitirán',
      error: 'con errores',
    }[action],
  })),
);

const visibleRows = computed(() =>
  filter.value ? props.preview.rows.filter((row) => row.action === filter.value) : props.preview.rows,
);

function toggleFilter(action: ImportRowAction) {
  filter.value = filter.value === action ? null : action;
}
</script>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.preview-counts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
}

.preview-count {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.preview-count:disabled {
  cursor: default;
  opacity: 0.6;
}

.preview-count:not(:disabled):hover,
.preview-count.is-selected {
  border-color: var(--primary);
}

.preview-count:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.preview-count-value {
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--text-main);
}

.preview-count.is-create .preview-count-value { color: var(--color-success-text); }
.preview-count.is-update .preview-count-value { color: var(--primary); }
.preview-count.is-skip .preview-count-value { color: var(--color-warning-text); }
.preview-count.is-error .preview-count-value { color: var(--color-danger-text); }

.preview-count-label {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.preview-columns {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
}

.preview-columns-title {
  margin-right: var(--space-1);
  color: var(--text-muted);
}

.preview-columns-title:not(:first-child) {
  margin-left: var(--space-2);
}

.preview-chip {
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-primary-light);
  color: var(--text-main);
}

.preview-chip.is-muted {
  background: var(--bg-app);
  color: var(--text-muted);
  text-decoration: line-through;
}

.preview-table-wrap {
  max-height: 420px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.preview-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.preview-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: var(--space-2) var(--space-3);
  background: var(--bg-app);
  color: var(--text-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  text-align: left;
}

.preview-table td {
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--border);
  color: var(--text-main);
  vertical-align: top;
}

.col-row {
  width: 56px;
  color: var(--text-muted) !important;
  font-variant-numeric: tabular-nums;
}

.col-key {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.col-action {
  width: 130px;
}

.col-detail {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.preview-note {
  color: var(--text-muted);
  font-size: var(--text-xs);
}

.preview-empty,
.preview-hint {
  color: var(--text-muted);
  font-size: var(--text-sm);
}

.preview-empty {
  text-align: center;
}

.preview-hint {
  margin: 0;
}

@media (max-width: 640px) {
  .preview-counts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
