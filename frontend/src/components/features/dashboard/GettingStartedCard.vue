<template>
  <!-- Lista de primeros pasos con progreso; se completa sola con datos reales. -->
  <UiCard class="getting-started">
    <template #header>
      <div class="gs-header">
        <div>
          <h2 class="gs-title">Primeros pasos</h2>
          <p class="gs-subtitle">
            {{ doneCount }} de {{ steps.length }} listos · deja tu empresa preparada para trabajar.
          </p>
        </div>
        <UiButton variant="ghost" size="sm" width="auto" @click="emit('hide')">Ocultar</UiButton>
      </div>
      <div
        class="gs-progress"
        role="progressbar"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label="Primeros pasos completados"
      >
        <span :style="{ width: `${percent}%` }" />
      </div>
    </template>

    <ol class="gs-list">
      <li v-for="step in orderedSteps" :key="step.key" class="gs-step" :class="{ 'is-done': step.done }">
        <span class="gs-check" aria-hidden="true">
          <IconCheck v-if="step.done" :size="14" stroke-width="2.5" />
        </span>
        <div class="gs-copy">
          <strong>
            {{ step.title }}
            <span v-if="step.done" class="sr-only">(completado)</span>
          </strong>
          <span>{{ step.description }}</span>
        </div>
        <router-link
          v-if="!step.done"
          :to="{ path: companyPath(step.path), query: step.query }"
          class="gs-action"
        >
          {{ step.action }}
          <IconArrowRight :size="14" aria-hidden="true" />
        </router-link>
      </li>
    </ol>
  </UiCard>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { IconArrowRight, IconCheck } from '@tabler/icons-vue';
import { useCompanyPath } from '@/composables/useCompanyPath';
import type { GettingStartedStep } from '@/utils/getting-started';

const props = defineProps<{ steps: GettingStartedStep[] }>();
const emit = defineEmits<{ hide: [] }>();
const { companyPath } = useCompanyPath();

const doneCount = computed(() => props.steps.filter((step) => step.done).length);
const percent = computed(() =>
  props.steps.length === 0 ? 0 : Math.round((doneCount.value / props.steps.length) * 100),
);
/** Pendientes primero, para que lo siguiente por hacer quede arriba. */
const orderedSteps = computed(() =>
  [...props.steps].sort((a, b) => Number(a.done) - Number(b.done)),
);
</script>

<style scoped>
.gs-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.gs-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.gs-subtitle {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.gs-progress {
  height: 6px;
  margin-top: var(--space-3);
  border-radius: 999px;
  background: var(--bg-app);
  overflow: hidden;
}

.gs-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--primary);
  transition: width 0.3s ease;
}

.gs-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gs-step {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}

.gs-step + .gs-step {
  border-top: 1px solid var(--border);
}

.gs-check {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border: 2px solid var(--border);
  border-radius: 50%;
  color: var(--primary-contrast, #fff);
}

.is-done .gs-check {
  border-color: var(--color-success, var(--primary));
  background: var(--color-success, var(--primary));
}

.gs-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.gs-copy strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.gs-copy span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.is-done .gs-copy strong {
  color: var(--text-muted);
  text-decoration: line-through;
}

.gs-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--primary);
  text-decoration: none;
}

.gs-action:hover {
  text-decoration: underline;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
