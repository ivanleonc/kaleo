<template>
  <AuthenticatedLayout>
    <div class="dashboard-content">
      <!-- Bienvenida -->
      <section class="welcome" aria-labelledby="welcome-title">
        <div class="welcome-main">
          <p class="welcome-date">{{ todayText }}</p>
          <h1 id="welcome-title" class="welcome-title">{{ greeting }}</h1>
          <p class="welcome-company">
            <UiAvatar :src="company?.logo_url" :name="companyName" size="xs" />
            <span>
              <strong>{{ companyName }}</strong>
              <template v-if="roleText"> · {{ roleText }}</template>
            </span>
            <UiBadge v-if="planName" size="sm" :variant="planStatus.variant" :title="`Plan ${planName}`">
              {{ planName }}<template v-if="planStatus.label !== 'Activo'"> · {{ planStatus.label }}</template>
            </UiBadge>
          </p>
        </div>
        <div class="welcome-actions">
          <UiButton
            v-if="can(Permissions.USERS.CREATE)"
            width="auto"
            @click="router.push(companyPath('/members'))"
          >
            <IconUserPlus :size="16" /> Invitar miembro
          </UiButton>
          <UiButton
            v-if="hiddenGettingStarted && gettingStartedPending > 0"
            variant="outline"
            width="auto"
            @click="showGettingStarted"
          >
            <IconListCheck :size="16" /> Primeros pasos ({{ gettingStartedPending }})
          </UiButton>
        </div>
      </section>

      <UiErrorState v-if="error" :description="error" @retry="reload" />

      <template v-else>
        <!-- Avisos importantes -->
        <div v-if="notices.length > 0" class="notices">
          <UiAlert v-for="notice in notices" :key="notice.key" :type="notice.type">
            {{ notice.text }}
            <router-link v-if="notice.to" :to="notice.to" class="notice-link">{{ notice.action }}</router-link>
          </UiAlert>
        </div>

        <GettingStartedCard
          v-if="!isLoading && !hiddenGettingStarted && gettingStartedPending > 0"
          :steps="gettingStartedSteps"
          @hide="hideGettingStarted"
        />

        <!-- Métricas -->
        <div class="metrics-grid">
          <router-link v-if="can(Permissions.USERS.READ)" :to="companyPath('/members')" class="metric-link">
            <UiMetricCard
              title="Miembros activos"
              :value="activeMembers"
              :trend-text="membersTrend"
              :trend-type="pendingInvitations > 0 ? 'positive' : 'neutral'"
              color="blue"
              :loading="isLoading"
            >
              <template #icon><IconUsers :size="20" stroke-width="2" /></template>
            </UiMetricCard>
          </router-link>

          <router-link v-if="can(Permissions.ROLES.READ)" :to="companyPath('/roles')" class="metric-link">
            <UiMetricCard
              title="Roles"
              :value="totalRoles"
              :trend-text="customRolesCount === 1 ? '1 personalizado' : `${customRolesCount} personalizados`"
              color="purple"
              :loading="isLoading"
            >
              <template #icon><IconShieldLock :size="20" stroke-width="2" /></template>
            </UiMetricCard>
          </router-link>

          <router-link v-if="can(Permissions.BRANCHES.READ)" :to="companyPath('/branches')" class="metric-link">
            <UiMetricCard
              title="Sedes"
              :value="branchesCount ?? 0"
              :trend-text="(branchesCount ?? 0) === 0 ? 'Sin sedes registradas' : 'Ubicaciones de la empresa'"
              color="green"
              :loading="isLoading"
            >
              <template #icon><IconMapPin :size="20" stroke-width="2" /></template>
            </UiMetricCard>
          </router-link>

          <router-link :to="{ path: companyPath('/settings'), query: { tab: 'plan' } }" class="metric-link">
            <UiMetricCard
              title="Plan"
              :value="planName || 'Sin plan'"
              :trend-text="planTrend"
              :trend-type="topUsage?.state === 'full' ? 'negative' : 'neutral'"
              :color="topUsage && topUsage.state !== 'ok' ? 'orange' : 'green'"
              is-text
              :loading="isLoading"
            >
              <template #icon><IconPackage :size="20" stroke-width="2" /></template>
            </UiMetricCard>
          </router-link>
        </div>

        <!-- Accesos a los módulos -->
        <section class="section" aria-labelledby="modules-title">
          <div class="section-head">
            <h2 id="modules-title" class="section-title">Tus módulos</h2>
            <span class="section-hint">Lo que tienes habilitado en {{ companyName }}</span>
          </div>
          <div v-if="moduleShortcuts.length > 0" class="shortcuts-grid">
            <router-link
              v-for="item in moduleShortcuts"
              :key="item.path"
              :to="companyPath(item.path)"
              class="shortcut"
            >
              <span class="shortcut-icon" aria-hidden="true">
                <component :is="moduleIcon(item.icon)" :size="22" stroke-width="1.8" />
              </span>
              <span class="shortcut-copy">
                <strong>{{ item.title }}</strong>
                <span>{{ item.moduleName }}</span>
              </span>
              <UiBadge v-if="item.moduleStatus === 'trial'" size="sm" variant="info">Prueba</UiBadge>
              <UiBadge v-else-if="item.moduleStatus === 'read_only'" size="sm" variant="warning">
                Solo lectura
              </UiBadge>
            </router-link>
          </div>
          <UiCard v-else>
            <p class="empty-text">
              Tu rol todavía no tiene acceso a módulos de negocio. Pide al administrador de
              {{ companyName }} que te asigne un rol con acceso.
            </p>
          </UiCard>
        </section>

        <!-- Actividad + plan -->
        <div class="bottom-grid" :class="{ 'single-column': !can(Permissions.AUDIT.READ) }">
          <RecentActivityCard
            v-if="can(Permissions.AUDIT.READ)"
            :logs="auditLogs"
            :loading="isLoading"
          />

          <UiCard class="plan-card">
            <template #header>
              <div class="card-head">
                <h2 class="card-head-title">Uso del plan</h2>
                <router-link :to="{ path: companyPath('/settings'), query: { tab: 'plan' } }" class="card-head-link">
                  Ver detalle
                </router-link>
              </div>
            </template>

            <div v-if="isLoading" class="usage-list" aria-hidden="true">
              <UiSkeleton v-for="n in 3" :key="n" variant="text" width="100%" />
            </div>
            <template v-else>
              <p class="plan-line">
                <strong>{{ planName || 'Sin plan asignado' }}</strong>
                <span v-if="trialDaysLeft !== null"> · {{ trialDaysText }}</span>
              </p>
              <p v-if="usageRows.length === 0" class="empty-text">
                Tu plan no tiene límites de uso: puedes trabajar sin topes.
              </p>
              <ul v-else class="usage-list">
                <li v-for="row in usageRows.slice(0, 4)" :key="row.key" class="usage-row">
                  <div class="usage-head">
                    <span>{{ row.feature }} <small>· {{ row.module }}</small></span>
                    <span class="usage-value" :class="`usage-${row.state}`">{{ row.valueText }}</span>
                  </div>
                  <div
                    v-if="row.percent !== null"
                    class="usage-bar"
                    :class="`usage-${row.state}`"
                    role="progressbar"
                    :aria-valuenow="row.percent"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-label="`${row.feature} de ${row.module}`"
                  >
                    <span :style="{ width: `${Math.min(row.percent, 100)}%` }" />
                  </div>
                </li>
              </ul>
            </template>
          </UiCard>
        </div>
      </template>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { EntitlementsSnapshot } from '@saas/shared';
import { useAuthStore } from '@/stores/auth.store';
import { useCompanyStore } from '@/stores/company.store';
import { useModulesStore } from '@/stores/modules.store';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useDashboardData } from '@/composables/useDashboardData';
import { memberService } from '@/services/member.service';
import { roleService } from '@/services/role.service';
import { branchService } from '@/services/branch.service';
import { companyService } from '@/services/company.service';
import { entitlementService } from '@/services/entitlement.service';
import { invitationService } from '@/services/invitation.service';
import { auditService } from '@/services/audit.service';
import { Permissions } from '@/constants/permissions';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import GettingStartedCard from '@/components/features/dashboard/GettingStartedCard.vue';
import RecentActivityCard from '@/components/features/dashboard/RecentActivityCard.vue';
import { buildSidebarNav } from '@/components/layout/sidebar-nav';
import { moduleIcon } from '@/components/layout/module-icons';
import {
  IconListCheck,
  IconMapPin,
  IconPackage,
  IconShieldLock,
  IconUserPlus,
  IconUsers,
} from '@tabler/icons-vue';
import { buildGettingStartedSteps, greetingFor } from '@/utils/getting-started';
import { missingCompanyFields } from '@/utils/company-profile';
import { buildUsageRows, daysUntil, subscriptionStatus } from '@/utils/plan-format';
import { STORAGE_KEYS } from '@/utils/storage-keys';
import type { CompanyDetail } from '@/types/company';

const router = useRouter();
const authStore = useAuthStore();
const companyStore = useCompanyStore();
const modulesStore = useModulesStore();
const { companyId, companyPath } = useCompanyPath();

const can = (permission: string) => authStore.hasPermission(permission);
const when = <T,>(allowed: boolean, fetcher: () => Promise<T>) =>
  allowed ? fetcher() : Promise.resolve(null);

/**
 * Cada dato se pide solo si el usuario tiene permiso para verlo; si uno falla
 * queda en null y el resto del Panel se muestra igual.
 * Los conteos salen de `total` del servidor (limit: 1), no del tamaño de página.
 */
const { results, isLoading, error, reload } = useDashboardData(
  {
    allMembers: () => when(can(Permissions.USERS.READ), () => memberService.getMembers({ page: 1, limit: 1 })),
    activeMembers: () =>
      when(can(Permissions.USERS.READ), () => memberService.getMembers({ page: 1, limit: 1, status: 'active' })),
    invitations: () =>
      when(can(Permissions.USERS.READ) && Boolean(companyId.value), () => invitationService.list(companyId.value!)),
    roles: () => when(can(Permissions.ROLES.READ), () => roleService.getRoles()),
    branches: () => when(can(Permissions.BRANCHES.READ), () => branchService.getBranches({ page: 1, limit: 1 })),
    company: () =>
      when(can(Permissions.COMPANY.READ) && Boolean(companyId.value), () =>
        companyService.getCompany(companyId.value!),
      ),
    entitlements: () => entitlementService.getSnapshot(),
    audit: () => when(can(Permissions.AUDIT.READ), () => auditService.getLogs({ limit: 25 })),
  },
  { watch: companyId },
);

// --- Bienvenida ---
const firstName = computed(() => authStore.user?.name?.trim().split(/\s+/)[0] ?? '');
const greeting = computed(() =>
  firstName.value ? `${greetingFor()}, ${firstName.value}` : greetingFor(),
);
const todayText = computed(() => {
  const text = new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: authStore.user?.timezone || undefined,
  }).format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
});

const activeTenant = computed(
  () =>
    authStore.user?.tenants?.find((t) => t.id === authStore.activeTenantId) ??
    companyStore.allCompanies.find((c) => c.id === authStore.activeTenantId),
);
const company = computed(() => (results.value.company?.data ?? null) as CompanyDetail | null);
const companyName = computed(() => company.value?.name || activeTenant.value?.name || 'tu empresa');
const roleText = computed(() => {
  const roles = (activeTenant.value as { roles?: string[] } | undefined)?.roles ?? [];
  if (roles.length > 0) return roles.join(', ');
  return authStore.isSuperAdmin ? 'Super-admin' : '';
});

// --- Plan ---
const snapshot = computed(() => (results.value.entitlements?.data ?? null) as EntitlementsSnapshot | null);
const planName = computed(() => snapshot.value?.plan?.name ?? '');
const planStatus = computed(() => subscriptionStatus(snapshot.value?.plan?.status));
const trialDaysLeft = computed(() =>
  snapshot.value?.plan?.status === 'trialing' ? daysUntil(snapshot.value.trialEndsAt) : null,
);
const trialDaysText = computed(() => {
  const days = trialDaysLeft.value;
  if (days === null) return '';
  if (days === 0) return 'la prueba termina hoy';
  return days === 1 ? 'queda 1 día de prueba' : `quedan ${days} días de prueba`;
});

function moduleName(code: string): string {
  return modulesStore.modules.find((module) => module.code === code)?.name ?? code;
}
const usageRows = computed(() => buildUsageRows(snapshot.value, moduleName));
const topUsage = computed(() => usageRows.value.find((row) => row.percent !== null) ?? null);
const planTrend = computed(() => {
  if (trialDaysLeft.value !== null) return trialDaysText.value.replace(/^./, (c) => c.toUpperCase());
  if (topUsage.value) return `${topUsage.value.feature}: ${topUsage.value.percent}% usado`;
  return planStatus.value.label === '—' ? 'Sin plan asignado' : `Estado: ${planStatus.value.label}`;
});

// --- Equipo ---
const totalMembers = computed(() => results.value.allMembers?.total ?? 0);
const activeMembers = computed(() => results.value.activeMembers?.total ?? 0);
const pendingInvitations = computed(() => results.value.invitations?.data?.length ?? 0);
const membersTrend = computed(() => {
  const base = `De ${totalMembers.value} en total`;
  if (pendingInvitations.value === 0) return base;
  return `${base} · ${pendingInvitations.value} ${pendingInvitations.value === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}`;
});
const roles = computed(() => results.value.roles ?? null);
const totalRoles = computed(() => roles.value?.length ?? 0);
const customRolesCount = computed(() => roles.value?.filter((role) => !role.is_system && role.company_id).length ?? 0);
const branchesCount = computed(() => results.value.branches?.total ?? null);

const auditLogs = computed(() => results.value.audit?.data ?? []);

// --- Accesos a módulos: rutas de negocio a las que el usuario tiene acceso ---
const moduleShortcuts = computed(() => {
  const items = buildSidebarNav(modulesStore.modules, can).filter(
    (item) => item.moduleCode !== 'core.dashboard',
  );
  const business = items.filter((item) => !item.isCore);
  return (business.length > 0 ? business : items).slice(0, 8);
});

// --- Avisos ---
const notices = computed(() => {
  const list: { key: string; type: 'warning' | 'info'; text: string; to?: unknown; action?: string }[] = [];
  if (snapshot.value?.readOnly) {
    list.push({
      key: 'read-only',
      type: 'warning',
      text: 'La empresa está en modo solo lectura: puedes consultar, pero no crear ni editar.',
      to: { path: companyPath('/settings'), query: { tab: 'plan' } },
      action: 'Ver plan',
    });
  }
  if (trialDaysLeft.value !== null && trialDaysLeft.value <= 7) {
    list.push({
      key: 'trial',
      type: 'info',
      text: `Periodo de prueba: ${trialDaysText.value}.`,
      to: { path: companyPath('/settings'), query: { tab: 'plan' } },
      action: 'Ver plan',
    });
  }
  const full = usageRows.value.filter((row) => row.state === 'full');
  if (full.length > 0) {
    list.push({
      key: 'limit',
      type: 'warning',
      text: `Llegaste al límite de ${full.map((row) => `${row.feature} (${row.module})`).join(', ')}.`,
      to: { path: companyPath('/settings'), query: { tab: 'plan' } },
      action: 'Ver uso',
    });
  }
  return list;
});

// --- Primeros pasos ---
const gettingStartedSteps = computed(() =>
  buildGettingStartedSteps({
    missingCompanyFields: company.value ? missingCompanyFields(company.value).map((f) => f.label) : null,
    membersCount: results.value.allMembers ? totalMembers.value : null,
    pendingInvitations: results.value.invitations ? pendingInvitations.value : null,
    customRolesCount: roles.value ? customRolesCount.value : null,
    branchesCount: branchesCount.value,
    emailVerified: Boolean(authStore.user?.email_verified),
    can: {
      editCompany: can(Permissions.COMPANY.UPDATE),
      inviteMembers: can(Permissions.USERS.CREATE),
      manageRoles: can(Permissions.ROLES.CREATE),
      manageBranches: can(Permissions.BRANCHES.CREATE),
    },
  }),
);
const gettingStartedPending = computed(
  () => gettingStartedSteps.value.filter((step) => !step.done).length,
);

const hiddenGettingStarted = ref(false);
function hiddenKey(): string | null {
  return companyId.value ? STORAGE_KEYS.gettingStartedHidden(companyId.value) : null;
}
watch(
  companyId,
  () => {
    const key = hiddenKey();
    hiddenGettingStarted.value = key ? localStorage.getItem(key) === '1' : false;
  },
  { immediate: true },
);
function hideGettingStarted() {
  const key = hiddenKey();
  if (key) localStorage.setItem(key, '1');
  hiddenGettingStarted.value = true;
}
function showGettingStarted() {
  const key = hiddenKey();
  if (key) localStorage.removeItem(key);
  hiddenGettingStarted.value = false;
}
</script>

<style scoped>
.dashboard-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

/* Bienvenida */
.welcome {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-6);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(circle at 100% 0%, var(--primary-active, transparent) 0%, transparent 55%),
    var(--bg-card);
}

.welcome-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.welcome-date {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.welcome-title {
  margin: 0;
  font-size: var(--text-2xl, 1.6rem);
  font-weight: 700;
  color: var(--text-main);
}

.welcome-company {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.welcome-company strong {
  color: var(--text-main);
}

.welcome-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.notices {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.notice-link {
  margin-left: var(--space-2);
  font-weight: 500;
  color: inherit;
}

/* Métricas */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-4);
}

.metric-link {
  display: block;
  border-radius: var(--radius-lg);
  color: inherit;
  text-decoration: none;
}

.metric-link .metric-card {
  height: 100%;
  cursor: pointer;
}

/* Secciones */
.section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.section-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.section-hint {
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
}

.shortcut {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
}

.shortcut:hover {
  border-color: var(--primary);
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm, 0 2px 8px rgb(0 0 0 / 6%));
}

.shortcut:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.shortcut-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: var(--radius);
  background: var(--primary-active, var(--bg-hover));
  color: var(--primary);
}

.shortcut-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.shortcut-copy strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.shortcut-copy span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

/* Actividad + plan */
.bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.bottom-grid.single-column {
  grid-template-columns: minmax(0, 480px);
}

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

.plan-line {
  margin: 0 0 var(--space-3);
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.plan-line strong {
  color: var(--text-main);
}

.empty-text {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.usage-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.usage-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-main);
}

.usage-head small {
  color: var(--text-muted);
}

.usage-value {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.usage-value.usage-warn {
  color: var(--color-warning-text, var(--color-warning));
}

.usage-value.usage-full {
  color: var(--color-danger-text);
}

.usage-bar {
  height: 6px;
  margin-top: var(--space-1);
  border-radius: 999px;
  background: var(--bg-app);
  overflow: hidden;
}

.usage-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--primary);
}

.usage-bar.usage-warn span {
  background: var(--color-warning);
}

.usage-bar.usage-full span {
  background: var(--color-danger);
}

@media (max-width: 900px) {
  .bottom-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .welcome {
    padding: var(--space-4);
  }
}
</style>
