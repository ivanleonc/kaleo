<template>
  <div class="meta-line" role="status" aria-live="polite">
    <span v-if="loading" class="meta-loading">
      <span class="spinner" aria-hidden="true"></span>
      {{ loadingText }}
    </span>
    <template v-else-if="meta">
      <span v-if="meta.periodFromLabel">
        <IconCalendar :size="14" stroke-width="1.8" />
        {{ meta.periodFromLabel }} → {{ meta.periodToLabel }}
      </span>
      <span v-if="meta.source">
        <IconDatabase :size="14" stroke-width="1.8" />
        {{ meta.source }}
      </span>
      <span v-if="meta.lastBatch">
        <IconFileSpreadsheet :size="14" stroke-width="1.8" />
        Último lote #{{ meta.lastBatch.loteId }} · {{ meta.lastBatch.fileName }}
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { IconCalendar, IconDatabase, IconFileSpreadsheet } from '@tabler/icons-vue';
import type { EnergyBiMeta } from '@/types/energy-bi';

withDefaults(
  defineProps<{
    meta?: EnergyBiMeta | null;
    loading?: boolean;
    loadingText?: string;
  }>(),
  { meta: null, loading: false, loadingText: 'Consultando el Data Warehouse…' },
);
</script>

<style scoped>
.meta-line {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  min-height: 20px;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.meta-line span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.spinner {
  width: 12px;
  height: 12px;
  border: 2px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
