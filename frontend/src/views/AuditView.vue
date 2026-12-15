<template>
  <AuthenticatedLayout>
    <div class="audit-container">
      <UiPageHeader
        title="Auditoría"
        subtitle="Quién hizo qué y cuándo en tu organización."
      >
        <template #actions>
          <UiExportMenu :fetcher="exportLogs" />
        </template>
      </UiPageHeader>

      <AuditSummary
        v-if="summary"
        :summary="summary"
        :failed-active="failedOnly"
        @show-failed="toggleFailed"
      />

      <!-- Áreas: filtran con un clic -->
      <div class="audit-toolbar">
        <div class="audit-categories" role="group" aria-label="Filtrar por área">
          <button
            v-for="option in categoryOptions"
            :key="option.value"
            type="button"
            class="category-chip"
            :class="{ 'is-active': category === option.value }"
            :aria-pressed="category === option.value"
            @click="category = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <label class="include-reads">
          <input v-model="includeReads" type="checkbox" />
          Incluir consultas
        </label>
      </div>

      <UiTableFilters v-model="filterValues" :filters="filterDefs">
        <template #filter-from="{ values, update }">
          <div class="filter-dates" role="group" aria-label="Período personalizado">
            <input
              :value="values.from"
              type="date"
              class="filter-date"
              aria-label="Desde"
              @input="update('from', ($event.target as HTMLInputElement).value)"
            />
            <span class="date-sep">hasta</span>
            <input
              :value="values.to"
              type="date"
              class="filter-date"
              aria-label="Hasta"
              @input="update('to', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </template>
      </UiTableFilters>

      <p v-if="failedOnly" class="active-note">
        Mostrando solo intentos fallidos.
        <button type="button" class="link-btn" @click="failedOnly = false">Ver todo</button>
      </p>

      <!-- Cargando -->
      <div v-if="auditStore.isLoading && auditStore.logs.length === 0" class="audit-day" aria-hidden="true">
        <div v-for="n in 6" :key="n" class="audit-skeleton">
          <UiSkeleton variant="avatar" width="32px" height="32px" />
          <UiSkeleton variant="text" width="60%" />
        </div>
      </div>

      <UiErrorState
        v-else-if="auditStore.error && auditStore.logs.length === 0"
        title="No pudimos cargar la auditoría"
        :description="auditStore.error"
        @retry="auditStore.fetchLogs()"
      />

      <UiEmptyState
        v-else-if="!auditStore.isLoading && auditStore.logs.length === 0"
        :title="hasActiveFilters ? 'Nada coincide con estos filtros' : 'Todavía no hay actividad'"
        :description="
          hasActiveFilters
            ? 'Prueba con otra área, persona o período.'
            : 'Los cambios que hagan las personas de tu organización aparecerán aquí.'
        "
      >
        <template #icon>
          <IconClipboardList :size="48" stroke-width="1.5" />
        </template>
        <template v-if="hasActiveFilters" #action>
          <UiButton variant="outline" width="auto" @click="clearAll">Quitar filtros</UiButton>
        </template>
      </UiEmptyState>

      <!-- Línea de tiempo agrupada por día -->
      <div v-else class="audit-days" :aria-busy="auditStore.isLoading">
        <section v-for="group in dayGroups" :key="group.key" class="audit-day">
          <h2 class="audit-day-title">{{ group.label }}</h2>
          <ul class="audit-day-list">
            <AuditEventRow
              v-for="log in group.items"
              :key="log.id"
              :log="log"
              :lookups="lookups"
              :time-zone="timeZone"
            />
          </ul>
        </section>
      </div>

      <UiCursorPagination
        :has-prev="auditStore.hasPrev"
        :can-go-next="auditStore.canGoNext"
        :loading="auditStore.isLoading"
        :page-index="auditStore.pageIndex"
        :count="auditStore.logs.length"
        total-label="eventos"
        @next="auditStore.nextPage"
        @prev="auditStore.prevPage"
      />
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuditStore } from '@/stores/audit.store';
import { useAuthStore } from '@/stores/auth.store';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useFilterSync } from '@/composables/useFilterSync';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiTableFilters, { type TableFilterDef } from '@/components/ui/UiTableFilters.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiCursorPagination from '@/components/ui/UiCursorPagination.vue';
import UiExportMenu from '@/components/ui/UiExportMenu.vue';
import UiButton from '@/components/ui/UiButton.vue';
import AuditEventRow from '@/components/features/audit/AuditEventRow.vue';
import AuditSummary from '@/components/features/audit/AuditSummary.vue';
import { auditService } from '@/services/audit.service';
import { memberService } from '@/services/member.service';
import { roleService } from '@/services/role.service';
import { branchService } from '@/services/branch.service';
import { Permissions } from '@/constants/permissions';
import type { ExportFormat } from '@/api/export';
import type { AuditFilters, AuditSummary as AuditSummaryData } from '@/types/audit';
import { resolveUserTimeZone, useNowTick } from '@/utils/date';
import {
  AUDIT_CATEGORY_OPTIONS,
  groupAuditByDay,
  type AuditCategory,
  type AuditLookups,
} from '@/utils/audit-describe';
import { IconClipboardList } from '@tabler/icons-vue';

type Period = '' | 'today' | '7d' | '90d' | 'custom';
const PERIODS: Period[] = ['', 'today', '7d', '90d', 'custom'];
const DAY_MS = 24 * 60 * 60 * 1000;

const route = useRoute();
const router = useRouter();
const auditStore = useAuditStore();
const authStore = useAuthStore();
const { companyId } = useCompanyPath();

// --- Estado inicial desde la URL (enlaces compartibles, "Ver actividad") ---
const query = (route.query ?? {}) as Record<string, string | undefined>;
const initialCategory = AUDIT_CATEGORY_OPTIONS.some((c) => c.value === query.category)
  ? (query.category as AuditCategory)
  : '';
const initialPeriod = PERIODS.includes(query.period as Period) ? (query.period as Period) : '';

const category = ref<AuditCategory | ''>(initialCategory);
const includeReads = ref(query.reads === '1');
const failedOnly = ref(query.failed === '1');
const filterValues = ref<Record<string, string>>({
  search: query.search ?? '',
  userId: query.userId ?? '',
  period: initialPeriod,
  from: initialPeriod === 'custom' ? (query.from ?? '') : '',
  to: initialPeriod === 'custom' ? (query.to ?? '') : '',
});

const categoryOptions = computed(() => [
  { value: '' as const, label: 'Todo' },
  ...AUDIT_CATEGORY_OPTIONS,
]);

// --- Personas y nombres para traducir ids en los cambios ---
const people = ref<{ id: string; name: string }[]>([]);
const lookups = ref<AuditLookups>({ names: new Map() });

async function loadReferenceData() {
  const names = new Map<string, string>();
  const tasks: Promise<unknown>[] = [];
  if (authStore.hasPermission(Permissions.USERS.READ)) {
    tasks.push(
      memberService
        .getMembers({ limit: 100, sortBy: 'name', sortDir: 'asc' })
        .then((res) => {
          people.value = res.data.map((m) => ({ id: m.id, name: m.name || m.email }));
          res.data.forEach((m) => names.set(m.id, m.name || m.email));
        })
        .catch(() => {}),
    );
  }
  if (authStore.hasPermission(Permissions.ROLES.READ)) {
    tasks.push(
      roleService
        .getRoles()
        .then((roles) => roles.forEach((r) => names.set(r.id, r.name)))
        .catch(() => {}),
    );
  }
  if (authStore.hasPermission(Permissions.BRANCHES.READ)) {
    tasks.push(
      branchService
        .getBranches({ limit: 100 })
        .then((res) => res.data.forEach((b) => names.set(b.id, b.name)))
        .catch(() => {}),
    );
  }
  await Promise.all(tasks);
  lookups.value = { names };
}

const filterDefs = computed<TableFilterDef[]>(() => {
  const defs: TableFilterDef[] = [
    {
      key: 'search',
      type: 'search',
      label: 'Buscar por persona o registro',
      placeholder: 'Buscar por persona, rol, sede, correo…',
      grow: true,
    },
  ];
  if (people.value.length > 0) {
    defs.push({
      key: 'userId',
      type: 'select',
      label: 'Filtrar por persona',
      searchable: true,
      options: [
        { label: 'Todas las personas', value: '' },
        ...people.value.map((p) => ({ label: p.name, value: p.id })),
      ],
    });
  }
  defs.push({
    key: 'period',
    type: 'select',
    label: 'Período',
    options: [
      { label: 'Últimos 30 días', value: '' },
      { label: 'Hoy', value: 'today' },
      { label: 'Últimos 7 días', value: '7d' },
      { label: 'Últimos 90 días', value: '90d' },
      { label: 'Personalizado', value: 'custom' },
    ],
  });
  if (filterValues.value.period === 'custom') {
    defs.push({ key: 'from', type: 'date', label: 'Fechas', format: () => 'Fechas personalizadas' });
  }
  return defs;
});

function periodRange(v: Record<string, string>): { from?: string; to?: string } {
  const now = new Date();
  if (v.period === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString() };
  }
  if (v.period === '7d') return { from: new Date(now.getTime() - 7 * DAY_MS).toISOString() };
  if (v.period === '90d') return { from: new Date(now.getTime() - 90 * DAY_MS).toISOString() };
  if (v.period === 'custom') {
    return {
      from: v.from ? new Date(`${v.from}T00:00:00`).toISOString() : undefined,
      to: v.to ? new Date(`${v.to}T23:59:59.999`).toISOString() : undefined,
    };
  }
  return {};
}

const activeFilters = computed<AuditFilters>(() => ({
  search: filterValues.value.search?.trim() || undefined,
  userId: filterValues.value.userId || undefined,
  ...periodRange(filterValues.value),
  category: category.value || undefined,
  kind: includeReads.value ? 'all' : 'changes',
  failed: failedOnly.value || undefined,
}));

const hasActiveFilters = computed(
  () =>
    !!category.value ||
    failedOnly.value ||
    Object.entries(filterValues.value).some(([, value]) => value !== ''),
);

// Un solo objeto observado: cualquier cambio vuelve a la primera página.
const syncSource = computed<Record<string, string>>(() => ({
  ...filterValues.value,
  category: category.value,
  reads: includeReads.value ? '1' : '',
  failed: failedOnly.value ? '1' : '',
}));
useFilterSync(syncSource, () => auditStore.setFilters(activeFilters.value));

watch(syncSource, (v) => {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(v)) if (value) next[key] = value;
  if (v.period !== 'custom') {
    delete next.from;
    delete next.to;
  }
  Promise.resolve(router.replace?.({ query: next })).catch(() => {});
});

watch(companyId, (newId, oldId) => {
  if (newId && oldId && newId !== oldId) {
    clearAll();
    void loadSummary();
    void loadReferenceData();
  }
});

function clearAll() {
  category.value = '';
  failedOnly.value = false;
  includeReads.value = false;
  filterValues.value = { search: '', userId: '', period: '', from: '', to: '' };
}

function toggleFailed() {
  failedOnly.value = !failedOnly.value;
}

// --- Resumen ---
const summary = ref<AuditSummaryData | null>(null);
async function loadSummary() {
  try {
    summary.value = (await auditService.getSummary()).data;
  } catch {
    summary.value = null;
  }
}

// --- Presentación ---
const timeZone = computed(() => resolveUserTimeZone(authStore.user?.timezone));
const nowTick = useNowTick();
const dayGroups = computed(() =>
  groupAuditByDay(auditStore.logs, new Date(nowTick.value), timeZone.value),
);

function exportLogs(format: ExportFormat) {
  return auditService.exportLogs({ ...activeFilters.value, format });
}

onMounted(() => {
  auditStore.setFilters(activeFilters.value);
  void loadSummary();
  void loadReferenceData();
});
</script>

<style scoped>
.audit-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5, 1.25rem);
}

.audit-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.audit-categories {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.category-chip {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-card);
  color: var(--text-main);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.category-chip:hover {
  border-color: var(--primary);
}

.category-chip.is-active {
  border-color: var(--primary);
  background: var(--color-primary-light);
  color: var(--primary);
  font-weight: 600;
}

.category-chip:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.include-reads {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-muted);
  cursor: pointer;
}

.filter-dates {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.filter-date {
  height: 2rem;
  padding: 0 var(--space-2);
  font-size: var(--text-sm);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-app);
  color: var(--text-main);
}

.filter-date:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.date-sep {
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.active-note {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-danger-text);
}

.link-btn {
  padding: 0;
  border: none;
  background: none;
  color: var(--primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.audit-days {
  display: flex;
  flex-direction: column;
  gap: var(--space-5, 1.25rem);
}

.audit-day-title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
  text-transform: none;
}

.audit-day-list,
.audit-day {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  overflow: hidden;
}

.audit-day {
  border: none;
  background: transparent;
  overflow: visible;
}

.audit-skeleton {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
}
</style>
