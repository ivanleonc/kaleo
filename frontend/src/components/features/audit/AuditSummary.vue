<template>
  <!-- Resumen de los últimos días: cambios, personas activas e intentos fallidos. -->
  <section class="audit-summary" aria-label="Resumen de actividad">
    <div class="audit-stat">
      <span class="audit-stat-value">{{ summary.changes }}</span>
      <span class="audit-stat-label">Cambios en {{ summary.days }} días</span>
    </div>
    <div class="audit-stat">
      <span class="audit-stat-value">{{ summary.people }}</span>
      <span class="audit-stat-label">
        {{ summary.people === 1 ? 'Persona hizo cambios' : 'Personas hicieron cambios' }}
      </span>
    </div>
    <button
      type="button"
      class="audit-stat is-button"
      :class="{ 'has-failed': summary.failed > 0, 'is-active': failedActive }"
      :disabled="summary.failed === 0"
      :aria-pressed="failedActive"
      @click="emit('show-failed')"
    >
      <span class="audit-stat-value">{{ summary.failed }}</span>
      <span class="audit-stat-label">
        Intentos fallidos
        <template v-if="summary.failed > 0">· {{ failedActive ? 'mostrando' : 'ver' }}</template>
      </span>
    </button>
  </section>
</template>

<script setup lang="ts">
import type { AuditSummary } from '@/types/audit';

defineProps<{ summary: AuditSummary; failedActive?: boolean }>();
const emit = defineEmits<{ 'show-failed': [] }>();
</script>

<style scoped>
.audit-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-3);
}

.audit-stat {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  color: var(--text-main);
  font: inherit;
  text-align: left;
}

.audit-stat.is-button {
  cursor: pointer;
}

.audit-stat.is-button:disabled {
  cursor: default;
}

.audit-stat.is-button:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.audit-stat.has-failed {
  border-left: 3px solid var(--color-danger);
}

.audit-stat.is-active {
  border-color: var(--color-danger);
  background: var(--color-danger-bg);
}

.audit-stat-value {
  font-size: var(--text-xl, 1.25rem);
  font-weight: 700;
  line-height: 1.2;
}

.audit-stat-label {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
</style>
