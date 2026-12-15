<template>
  <!--
    Un evento de auditoría como frase: "Ana creó el rol Analista · 10:42".
    Al expandir muestra los cambios legibles y, aparte y colapsados, los
    detalles técnicos (método, ruta, código, IP…) para soporte.
  -->
  <li class="audit-row" :class="[`tone-${info.tone}`, { 'is-read': info.isRead, 'is-open': open }]">
    <button
      type="button"
      class="audit-row-main"
      :aria-expanded="open"
      :aria-controls="detailId"
      @click="open = !open"
    >
      <span class="audit-row-icon" aria-hidden="true">
        <component :is="icon" :size="16" />
      </span>

      <span class="audit-row-text">
        <span class="audit-row-sentence">
          <span v-if="info.failed" class="audit-failed-tag">Intento fallido</span>
          <strong>{{ info.actor }}</strong>
          {{ info.verb }}
          <strong v-if="info.object" class="audit-row-object">{{ info.object }}</strong>
        </span>
        <span class="audit-row-meta">
          <span class="audit-row-category">{{ categoryLabel }}</span>
          <template v-if="changes.length">
            · {{ changes.length === 1 ? '1 cambio' : `${changes.length} cambios` }}
          </template>
          <template v-if="info.failureReason"> · {{ info.failureReason }}</template>
        </span>
      </span>

      <time class="audit-row-time" :datetime="log.created_at" :title="fullDate">{{ time }}</time>
      <IconChevronDown :size="16" class="audit-row-chevron" aria-hidden="true" />
    </button>

    <div v-if="open" :id="detailId" class="audit-row-detail">
      <ul v-if="changes.length" class="audit-changes" aria-label="Cambios">
        <li v-for="(change, i) in changes" :key="i" class="audit-change">
          <span class="audit-change-field">{{ change.field }}</span>
          <span v-if="change.kind === 'value'" class="audit-change-value">
            <template v-if="change.before !== null && change.after !== null">
              <span class="value-before">{{ change.before }}</span>
              <IconArrowRight :size="12" aria-label="cambió a" />
              <span class="value-after">{{ change.after }}</span>
            </template>
            <span v-else-if="change.after !== null" class="value-after">{{ change.after }}</span>
            <span v-else class="value-before">{{ change.before }}</span>
          </span>
          <span v-else class="audit-change-value">
            <span v-for="item in change.added" :key="`+${item}`" class="list-added">+ {{ item }}</span>
            <span v-for="item in change.removed" :key="`-${item}`" class="list-removed">− {{ item }}</span>
          </span>
        </li>
      </ul>
      <p v-else class="audit-no-changes">Esta acción no registró cambios de datos.</p>

      <details class="audit-tech">
        <summary>Detalles técnicos</summary>
        <dl class="audit-tech-list">
          <dt>Acción</dt>
          <dd><code>{{ log.action }}</code></dd>
          <template v-if="log.response_status">
            <dt>Respuesta</dt>
            <dd>{{ log.response_status }}<template v-if="log.duration_ms"> · {{ log.duration_ms }} ms</template></dd>
          </template>
          <dt>Fecha exacta</dt>
          <dd>{{ fullDate }}</dd>
          <template v-if="log.ip_address">
            <dt>IP</dt>
            <dd>{{ log.ip_address }}</dd>
          </template>
          <template v-if="log.user_agent">
            <dt>Dispositivo</dt>
            <dd>{{ device }}</dd>
          </template>
          <template v-if="log.user_email">
            <dt>Correo</dt>
            <dd>{{ log.user_email }}</dd>
          </template>
          <dt>Registro</dt>
          <dd>{{ log.entity_type }} <code>{{ log.entity_id }}</code></dd>
        </dl>
      </details>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  IconArrowRight,
  IconBuilding,
  IconChevronDown,
  IconCreditCard,
  IconEye,
  IconLayoutGrid,
  IconShieldLock,
  IconUsers,
  IconUserShield,
} from '@tabler/icons-vue';
import type { AuditLog } from '@/types/audit';
import {
  auditCategoryLabel,
  auditChanges,
  auditTime,
  describeAuditEvent,
  type AuditCategory,
  type AuditLookups,
} from '@/utils/audit-describe';
import { formatDateTime } from '@/utils/date';
import { describeUserAgent } from '@/utils/user-agent';

const props = defineProps<{
  log: AuditLog;
  lookups?: AuditLookups;
  timeZone?: string;
}>();

const open = ref(false);
const detailId = computed(() => `audit-detail-${props.log.id}`);

const info = computed(() => describeAuditEvent(props.log));
const changes = computed(() => auditChanges(props.log, props.lookups));
const categoryLabel = computed(() => auditCategoryLabel(info.value.category));

const ICONS: Record<AuditCategory, unknown> = {
  team: IconUsers,
  roles: IconUserShield,
  company: IconBuilding,
  plan: IconCreditCard,
  security: IconShieldLock,
  modules: IconLayoutGrid,
};
const icon = computed(() => (info.value.isRead ? IconEye : ICONS[info.value.category]));

const time = computed(() => auditTime(props.log.created_at, props.timeZone));
const fullDate = computed(() => formatDateTime(props.log.created_at, props.timeZone));
const device = computed(() => {
  const d = describeUserAgent(props.log.user_agent ?? '');
  return [d.browser, d.os].filter(Boolean).join(' en ') || props.log.user_agent;
});
</script>

<style scoped>
.audit-row {
  border-bottom: 1px solid var(--border);
}

.audit-row:last-child {
  border-bottom: none;
}

.audit-row-main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: none;
  background: transparent;
  color: var(--text-main);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.audit-row-main:hover {
  background: var(--bg-app);
}

.audit-row-main:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}

.audit-row-icon {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--bg-app);
  color: var(--text-muted);
}

.tone-create .audit-row-icon { background: var(--color-success-bg); color: var(--color-success-text); }
.tone-update .audit-row-icon { background: var(--color-primary-light); color: var(--primary); }
.tone-delete .audit-row-icon { background: var(--color-danger-bg); color: var(--color-danger-text); }
.tone-security .audit-row-icon { background: var(--color-warning-bg); color: var(--color-warning-text); }
.tone-failed .audit-row-icon { background: var(--color-danger-bg); color: var(--color-danger-text); }

.audit-row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.audit-row-sentence {
  font-size: var(--text-sm);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.audit-row-object {
  color: var(--text-main);
}

.audit-failed-tag {
  display: inline-block;
  margin-right: var(--space-1);
  padding: 0 6px;
  border-radius: 999px;
  background: var(--color-danger-bg);
  color: var(--color-danger-text);
  font-size: var(--text-xs);
  font-weight: 600;
}

.audit-row-meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.audit-row-time {
  font-size: var(--text-xs);
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.audit-row-chevron {
  color: var(--text-muted);
  transition: transform 0.15s ease;
}

.is-open .audit-row-chevron {
  transform: rotate(180deg);
}

/* Consultas: presentes pero sin competir con los cambios. */
.is-read .audit-row-sentence {
  color: var(--text-muted);
}

.is-read .audit-row-sentence strong {
  font-weight: 500;
}

.audit-row-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 var(--space-4) var(--space-4) calc(var(--space-4) + 32px + var(--space-3));
}

.audit-changes {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.audit-change {
  display: grid;
  grid-template-columns: minmax(110px, 180px) minmax(0, 1fr);
  gap: var(--space-3);
  font-size: var(--text-sm);
}

.audit-change-field {
  color: var(--text-muted);
}

.audit-change-value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  overflow-wrap: anywhere;
}

.value-before {
  color: var(--text-muted);
  text-decoration: line-through;
}

.value-after {
  color: var(--text-main);
  font-weight: 500;
}

.list-added {
  color: var(--color-success-text);
}

.list-removed {
  color: var(--color-danger-text);
}

.audit-no-changes {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.audit-tech summary {
  font-size: var(--text-xs);
  color: var(--text-muted);
  cursor: pointer;
}

.audit-tech-list {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.audit-tech-list dt {
  font-weight: 600;
}

.audit-tech-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .audit-row-main {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .audit-row-chevron {
    display: none;
  }

  .audit-row-detail {
    padding-left: var(--space-4);
  }

  .audit-change {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .audit-row-chevron {
    transition: none;
  }
}
</style>
