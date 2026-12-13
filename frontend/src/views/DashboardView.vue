<template>
  <AuthenticatedLayout>
    <div class="dashboard-content">
      <UiPageHeader title="Dashboard" :subtitle="welcomeSubtitle" />

      <UiTabs
        v-model="activeTab"
        :tabs="TABS"
        group-label="Secciones del dashboard energético"
        variant="pills"
        panel-id-prefix="dashboard"
      />

      <div
        :id="`dashboard-panel-${activeTab}`"
        role="tabpanel"
        :aria-labelledby="`dashboard-tab-${activeTab}`"
      >
        <KeepAlive>
          <component :is="activePanel" :key="activeTab" />
        </KeepAlive>
      </div>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { IconAlertTriangle, IconChartPie, IconLayoutDashboard } from '@tabler/icons-vue';
import { useAuthStore } from '@/stores/auth.store';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import AnomaliasPanel from '@/components/features/energy-bi/AnomaliasPanel.vue';
import RentabilidadPanel from '@/components/features/energy-bi/RentabilidadPanel.vue';
import ResumenPanel from '@/components/features/energy-bi/ResumenPanel.vue';
import type { UiTabItem } from '@/types/ui';

type DashboardTab = 'anomalias' | 'rentabilidad' | 'resumen';

const TABS: UiTabItem[] = [
  { value: 'anomalias', label: 'Anomalías', icon: IconAlertTriangle },
  { value: 'rentabilidad', label: 'Rentabilidad', icon: IconChartPie },
  { value: 'resumen', label: 'Resumen', icon: IconLayoutDashboard },
];

const PANELS = {
  anomalias: AnomaliasPanel,
  rentabilidad: RentabilidadPanel,
  resumen: ResumenPanel,
} as const;

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

/** La pestaña vive en `?tab=` para poder compartir el enlace. */
const activeTab = computed<string>({
  get: () => {
    const tab = route.query.tab;
    return typeof tab === 'string' && tab in PANELS ? (tab as DashboardTab) : 'anomalias';
  },
  set: (tab) => {
    void router.replace({ query: { ...route.query, tab } });
  },
});

const activePanel = computed(() => PANELS[activeTab.value as keyof typeof PANELS]);

const welcomeSubtitle = computed(() => {
  const name = authStore.user?.name?.trim();
  return name
    ? `Hola, ${name}. Consumo energético del Cauca: anomalías, rentabilidad y resumen.`
    : 'Consumo energético del Cauca: anomalías, rentabilidad y resumen.';
});
</script>

<style scoped>
.dashboard-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
</style>
