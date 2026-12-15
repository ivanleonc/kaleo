<template>
  <li class="op" :class="{ 'is-highlighted': highlighted }">
    <div class="op-icon" :class="`is-${operation.kind}`" aria-hidden="true">
      <IconFileImport v-if="operation.kind === 'import'" :size="18" />
      <IconDatabaseExport v-else-if="operation.resource === 'workbook'" :size="18" />
      <IconFileExport v-else :size="18" />
    </div>

    <div class="op-body">
      <div class="op-header">
        <div class="op-heading">
          <h3 class="op-title">{{ operation.resource_label ?? operation.resource }}</h3>
          <p class="op-meta">
            {{ operationSubtitle(operation) }} · {{ formatDate(operation.created_at) }}
            <template v-if="operation.size"> · {{ formatBytes(operation.size) }}</template>
          </p>
        </div>
        <UiBadge size="sm" :variant="STATUS_INFO[operation.status].variant">
          {{ STATUS_INFO[operation.status].label }}
        </UiBadge>
      </div>

      <!-- Avance de una importación -->
      <div v-if="isActive(operation) && progress" class="op-progress">
        <div
          class="op-progress-bar"
          role="progressbar"
          :aria-valuenow="progress.processed"
          :aria-valuemin="0"
          :aria-valuemax="progress.total"
          :aria-label="`Avance de ${operation.resource_label ?? operation.resource}`"
        >
          <span :style="{ width: `${percent}%` }" />
        </div>
        <span class="op-progress-text">{{ progress.processed }} de {{ progress.total }} filas</span>
      </div>

      <p v-if="operation.error" class="op-error">{{ operation.error }}</p>

      <!-- Resultado de una importación -->
      <div v-if="counts" class="op-counts">
        <span v-if="counts.create" class="op-count is-create">{{ plural(counts.create, 'creado', 'creados') }}</span>
        <span v-if="counts.update" class="op-count is-update">{{ plural(counts.update, 'actualizado', 'actualizados') }}</span>
        <span v-if="counts.skip" class="op-count is-skip">{{ plural(counts.skip, 'omitido', 'omitidos') }}</span>
        <span v-if="counts.error" class="op-count is-error">{{ plural(counts.error, 'con error', 'con error') }}</span>
        <span v-if="!counts.create && !counts.update && !counts.skip && !counts.error" class="op-count">Sin cambios</span>
      </div>

      <details v-if="issues.length" class="op-details">
        <summary>Ver filas omitidas o con error ({{ issues.length }}{{ issuesTruncated ? '+' : '' }})</summary>
        <ImportPreviewPanel :preview="issuesPreview" applied />
      </details>

      <div class="op-actions">
        <UiButton
          v-if="operation.status === 'ready' && operation.filename"
          variant="outline"
          size="sm"
          width="auto"
          :loading="downloading"
          @click="emit('download', operation)"
        >
          <IconDownload :size="14" aria-hidden="true" />
          {{ operation.kind === 'import' ? 'Descargar filas para revisar' : 'Descargar' }}
        </UiButton>
        <UiButton
          v-if="operation.kind !== 'import' && !isActive(operation)"
          variant="ghost"
          size="sm"
          width="auto"
          @click="emit('retry', operation)"
        >
          <IconRefresh :size="14" aria-hidden="true" /> {{ operation.status === 'failed' ? 'Reintentar' : 'Generar de nuevo' }}
        </UiButton>
        <UiButton
          v-if="operation.kind === 'import' && !isActive(operation)"
          variant="ghost"
          size="sm"
          width="auto"
          @click="emit('import-again', operation)"
        >
          <IconFileImport :size="14" aria-hidden="true" /> Importar otro archivo
        </UiButton>
        <UiButton
          v-if="!isActive(operation)"
          variant="ghost"
          size="sm"
          width="auto"
          :aria-label="`Eliminar ${operation.resource_label ?? operation.resource} del historial`"
          @click="emit('remove', operation)"
        >
          <IconTrash :size="14" aria-hidden="true" />
        </UiButton>
      </div>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  IconDatabaseExport,
  IconDownload,
  IconFileExport,
  IconFileImport,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import ImportPreviewPanel from './ImportPreviewPanel.vue';
import { formatDate } from '@/utils/date';
import {
  formatBytes,
  importCounts,
  isActive,
  operationSubtitle,
  plural,
  STATUS_INFO,
} from '@/utils/operations';
import type { ImportPreview, Operation } from '@/types/operation';

const props = defineProps<{
  operation: Operation;
  downloading?: boolean;
  highlighted?: boolean;
}>();

const emit = defineEmits<{
  download: [operation: Operation];
  retry: [operation: Operation];
  remove: [operation: Operation];
  'import-again': [operation: Operation];
}>();

const progress = computed(() => props.operation.progress ?? null);
const percent = computed(() =>
  progress.value && progress.value.total > 0
    ? Math.round((progress.value.processed / progress.value.total) * 100)
    : 0,
);

const counts = computed(() => (props.operation.kind === 'import' ? importCounts(props.operation) : null));
const issues = computed(() => props.operation.result?.rows ?? []);
const issuesTruncated = computed(() => {
  const c = counts.value;
  return c ? c.skip + c.error > issues.value.length : false;
});

const issuesPreview = computed<ImportPreview>(() => ({
  resource: props.operation.resource,
  mode: props.operation.params?.mode ?? 'create',
  fileName: props.operation.params?.fileName ?? '',
  totalRows: props.operation.result?.total ?? 0,
  headers: { matched: [], unknown: [], missingRequired: [] },
  counts: counts.value ?? { create: 0, update: 0, skip: 0, error: 0 },
  rows: issues.value,
  truncated: issuesTruncated.value,
}));
</script>

<style scoped>
.op {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  transition: box-shadow 0.3s ease;
}

.op.is-highlighted {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--color-primary-light);
}

.op-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  background: var(--color-primary-light);
  color: var(--primary);
}

.op-icon.is-import {
  background: var(--color-success-bg);
  color: var(--color-success-text);
}

.op-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}

.op-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.op-heading {
  min-width: 0;
}

.op-title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--text-main);
}

.op-meta {
  margin: 2px 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.op-progress {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.op-progress-bar {
  flex: 1;
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-full);
  background: var(--bg-app);
}

.op-progress-bar span {
  display: block;
  height: 100%;
  background: var(--primary);
  transition: width 0.4s ease;
}

.op-progress-text {
  font-size: var(--text-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

.op-error {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-danger-text);
}

.op-counts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.op-count {
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--bg-app);
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.op-count.is-create { background: var(--color-success-bg); color: var(--color-success-text); }
.op-count.is-update { background: var(--color-primary-light); color: var(--primary); }
.op-count.is-skip { background: var(--color-warning-bg); color: var(--color-warning-text); }
.op-count.is-error { background: var(--color-danger-bg); color: var(--color-danger-text); }

.op-details summary {
  font-size: var(--text-sm);
  color: var(--primary);
  cursor: pointer;
}

.op-details[open] summary {
  margin-bottom: var(--space-3);
}

.op-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}

.op-actions:empty {
  display: none;
}
</style>
