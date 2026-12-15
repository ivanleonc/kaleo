<template>
  <!-- Últimos cambios de la empresa (auditoría), en lenguaje claro. -->
  <UiCard class="activity-card">
    <template #header>
      <div class="card-head">
        <h2 class="card-head-title">Actividad reciente</h2>
        <router-link :to="companyPath('/audit')" class="card-head-link">Ver todo</router-link>
      </div>
    </template>

    <div v-if="loading" class="activity-list" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="activity-row">
        <UiSkeleton variant="avatar" width="28px" height="28px" />
        <UiSkeleton variant="text" width="70%" />
      </div>
    </div>

    <p v-else-if="items.length === 0" class="activity-empty">
      Todavía no hay cambios registrados en la empresa.
    </p>

    <ul v-else class="activity-list">
      <li v-for="item in items" :key="item.log.id" class="activity-row">
        <UiAvatar :name="item.info.actor" size="xs" />
        <div class="activity-copy">
          <span>
            <strong>{{ item.info.actor }}</strong>
            {{ item.info.verb }}
            <strong v-if="item.info.object">{{ item.info.object }}</strong>
          </span>
          <time :datetime="item.log.created_at" :title="formatDateTime(item.log.created_at)">
            {{ formatRelativeTime(item.log.created_at, now) }}
          </time>
        </div>
        <span class="activity-dot" :class="`dot-${auditActionVariant(item.log.action)}`" aria-hidden="true" />
      </li>
    </ul>
  </UiCard>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { auditActionVariant, auditMethod } from '@/utils/audit-format';
import { describeAuditEvent } from '@/utils/audit-describe';
import { formatDateTime, formatRelativeTime, useNowTick } from '@/utils/date';
import type { AuditLog } from '@/types/audit';

const props = defineProps<{ logs: AuditLog[]; loading?: boolean; limit?: number }>();
const { companyPath } = useCompanyPath();
const now = useNowTick();

/** Solo cambios: las consultas (GET) y renovaciones de sesión son ruido aquí. */
const items = computed(() =>
  props.logs
    .filter((log) => auditMethod(log.action) !== 'GET' && !log.action.includes('/refresh'))
    .slice(0, props.limit ?? 6)
    .map((log) => ({ log, info: describeAuditEvent(log) })),
);
</script>

<style scoped>
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.card-head-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.card-head-link {
  font-size: var(--text-sm);
  color: var(--primary);
  text-decoration: none;
}

.card-head-link:hover {
  text-decoration: underline;
}

.activity-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.activity-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) 0;
}

.activity-row + .activity-row {
  border-top: 1px solid var(--border);
}

.activity-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
  font-size: var(--text-sm);
  color: var(--text-main);
}

.activity-copy > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-copy time {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.activity-dot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--text-light);
}

.dot-success { background: var(--color-success, var(--primary)); }
.dot-info { background: var(--primary); }
.dot-danger { background: var(--color-danger); }

.activity-empty {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}
</style>
