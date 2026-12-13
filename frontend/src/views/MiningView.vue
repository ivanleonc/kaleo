<template>
  <AuthenticatedLayout>
    <div class="mining-content">
      <UiPageHeader
        title="Minería de datos"
        subtitle="Focos críticos de pérdidas y segmentación tarifaria sobre el Data Warehouse."
      />

      <UiTabs
        v-model="activeTab"
        :tabs="TABS"
        group-label="Análisis de minería"
        variant="pills"
        panel-id-prefix="mining"
      />

      <div
        :id="`mining-panel-${activeTab}`"
        role="tabpanel"
        :aria-labelledby="`mining-tab-${activeTab}`"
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
import { IconChartDots3, IconTargetArrow } from '@tabler/icons-vue';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import FocosCriticosPanel from '@/components/features/energy-bi/FocosCriticosPanel.vue';
import SegmentacionPanel from '@/components/features/energy-bi/SegmentacionPanel.vue';
import type { UiTabItem } from '@/types/ui';

type MiningTab = 'focos' | 'segmentacion';

const TABS: UiTabItem[] = [
  { value: 'focos', label: 'Focos críticos', icon: IconTargetArrow },
  { value: 'segmentacion', label: 'Segmentación tarifaria', icon: IconChartDots3 },
];

const PANELS = {
  focos: FocosCriticosPanel,
  segmentacion: SegmentacionPanel,
} as const;

const route = useRoute();
const router = useRouter();

const activeTab = computed<string>({
  get: () => {
    const tab = route.query.tab;
    return typeof tab === 'string' && tab in PANELS ? (tab as MiningTab) : 'focos';
  },
  set: (tab) => {
    void router.replace({ query: { ...route.query, tab } });
  },
});

const activePanel = computed(() => PANELS[activeTab.value as keyof typeof PANELS]);
</script>

<style scoped>
.mining-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
</style>
