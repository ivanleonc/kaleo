<template>
  <div class="bi-panel">
    <EnergyFiltersBar
      v-model="draft"
      :loading="isLoading"
      :extra-active="extraActive"
      @apply="apply"
      @reset="resetFilters"
    >
      <template #extra>
        <UiMultiSelect
          v-model="draftExtra.grupoNovedad"
          label="Grupo de novedad"
          placeholder="Todos"
          size="sm"
          :options="noveltyOptions"
        />
        <UiInput
          v-model="draftExtra.codigoCircuito"
          label="Circuitos"
          placeholder="Ej. 16111, 41102"
          hint="Separa varios con comas"
        />
        <UiInput
          v-model="draftExtra.transformadorPdu"
          label="Transformadores PDU"
          placeholder="Ej. T1720, T14664"
          hint="Separa varios con comas"
        />
      </template>
    </EnergyFiltersBar>

    <EnergyBiMetaLine :meta="data?.meta" :loading="isLoading" />

    <UiErrorState v-if="error" :description="error" @retry="run" />

    <div v-else-if="!data" class="bi-loading" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="skeleton"></div>
    </div>

    <div v-else class="bi-panel" :class="{ 'bi-is-refreshing': isLoading }">
      <section class="bi-kpis" aria-label="Resumen de anomalías">
        <UiMetricCard
          title="Focos críticos"
          :value="formatInteger(data.summary.totalCriticalFoci)"
          trend-text="Circuito · transformador · novedad"
          :trend-type="data.summary.totalCriticalFoci > 0 ? 'negative' : 'neutral'"
          color="orange"
        >
          <template #icon><IconAlertTriangle :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Eventos de anomalía"
          :value="formatInteger(data.summary.totalEvents)"
          trend-text="Registros con novedad operativa"
          color="purple"
        >
          <template #icon><IconActivity :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Pérdida estimada"
          :value="formatEnergyKwh(data.summary.totalEstimatedLossKwh)"
          :trend-text="`Consumo asociado ${formatEnergyKwh(data.summary.totalConsumptionKwh)}`"
          trend-type="negative"
          color="orange"
        >
          <template #icon><IconTrendingDown :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Facturado en focos"
          :value="formatCopCompact(data.summary.totalBilledCop)"
          trend-text="Valor facturado de los focos"
          color="blue"
        >
          <template #icon><IconCash :size="20" stroke-width="2" /></template>
        </UiMetricCard>
      </section>

      <div class="bi-grid">
        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Eventos por grupo de novedad</h2>
            <p class="bi-section-subtitle">Participación de cada tipo de novedad.</p>
          </template>
          <UiChart
            :option="noveltyPieOption"
            height="300px"
            label="Eventos por grupo de novedad"
            :data-table="noveltyTable"
          />
        </UiCard>
        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Pérdida estimada por novedad</h2>
            <p class="bi-section-subtitle">Energía no facturada asociada a cada grupo.</p>
          </template>
          <UiChart
            :option="noveltyLossOption"
            height="300px"
            label="Pérdida estimada por grupo de novedad"
            :data-table="noveltyTable"
          />
        </UiCard>
      </div>

      <UiCard>
        <template #header>
          <div class="table-header">
            <div>
              <h2 class="bi-section-title">Focos críticos</h2>
              <p class="bi-section-subtitle">
                {{ formatInteger(data.pagination.total) }} focos por circuito, transformador y novedad.
              </p>
            </div>
            <div class="order-select">
              <UiSelect
                v-model="orderBy"
                label="Ordenar por"
                size="sm"
                :clearable="false"
                :options="ORDER_OPTIONS"
              />
            </div>
          </div>
        </template>

        <UiEmptyState
          v-if="data.criticalZones.length === 0"
          title="Sin focos críticos"
          description="No hay focos para los filtros seleccionados."
        />

        <template v-else>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <caption class="sr-only">Focos críticos de anomalías</caption>
              <thead>
                <tr>
                  <th scope="col">Municipio</th>
                  <th scope="col">Circuito / PDU</th>
                  <th scope="col">Novedad</th>
                  <th scope="col" class="bi-num">Eventos</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Consumo</th>
                  <th scope="col" class="bi-num">Pérdida</th>
                  <th scope="col" class="bi-num">% Pérdida</th>
                  <th scope="col" class="bi-num">Periodos</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="zone in data.criticalZones" :key="zone.id">
                  <td data-label="Municipio">
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ zone.municipality }}</span>
                      <span class="bi-cell-sub">{{ zone.zone }} · {{ zone.codigoMunicipio }}</span>
                    </div>
                  </td>
                  <td data-label="Circuito / PDU">
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ zone.codigoCircuito }}</span>
                      <span class="bi-cell-sub">{{ zone.transformadorPdu }}</span>
                    </div>
                  </td>
                  <td data-label="Novedad">{{ noveltyLabel(zone.grupoNovedad) }}</td>
                  <td data-label="Eventos" class="bi-num">{{ formatInteger(zone.totalEvents) }}</td>
                  <td data-label="Clientes" class="bi-num">{{ formatInteger(zone.clients) }}</td>
                  <td data-label="Consumo" class="bi-num">{{ formatEnergyKwh(zone.consumptionKwh) }}</td>
                  <td data-label="Pérdida" class="bi-num">{{ formatEnergyKwh(zone.lossesKwh) }}</td>
                  <td data-label="% Pérdida" class="bi-num">
                    <strong>{{ formatPercent(zone.lossesPct) }}</strong>
                  </td>
                  <td data-label="Periodos" class="bi-num">{{ zone.periodsCount }}</td>
                  <td data-label="Estado">
                    <UiBadge size="sm" :variant="statusVariant(zone.status)" :label="statusLabel(zone.status)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="bi-table-footer">
            <UiPagination
              :page="page"
              :total="data.pagination.total"
              :limit="limit"
              show-page-size
              :page-size-options="[10, 20, 50, 100]"
              @update:page="goToPage"
              @update:limit="changeLimit"
            />
          </div>
        </template>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { EChartsCoreOption } from 'echarts/core';
import {
  IconActivity,
  IconAlertTriangle,
  IconCash,
  IconTrendingDown,
} from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiChart from '@/components/ui/UiChart.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import UiMultiSelect from '@/components/ui/UiMultiSelect.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import EnergyFiltersBar from './EnergyFiltersBar.vue';
import EnergyBiMetaLine from './EnergyBiMetaLine.vue';
import './energy-bi.css';
import {
  escapeHtml,
  useChartTheme,
  useEnergyCatalog,
  useEnergyQuery,
} from '@/composables/useEnergyBi';
import {
  cloneEnergyBiFilters,
  emptyEnergyBiFilters,
  energyBiService,
  splitList,
} from '@/services/energy-bi.service';
import type { AnomalyOrderBy, AnomaliaCriticalZone, EnergyBiFilters } from '@/types/energy-bi';
import type { UiSelectOption } from '@/types/ui';
import {
  formatCopCompact,
  formatEnergyKwh,
  formatInteger,
  formatPercent,
} from '@/utils/number';

const NOVELTY_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  MEDIDOR_FRENADO: 'Medidor frenado',
  CREG105: 'CREG 105',
  DESOCUPADO: 'Desocupado',
  CODIGO_0: 'Código 0',
  OTRO: 'Otro',
};

const ORDER_OPTIONS: UiSelectOption[] = [
  { label: 'Pérdida estimada', value: 'perdida_estimada_kwh' },
  { label: 'Total de eventos', value: 'total_eventos' },
  { label: 'Clientes afectados', value: 'clientes_afectados' },
  { label: 'Consumo facturado', value: 'consumo_facturado_kwh' },
];

function noveltyLabel(value: string): string {
  return NOVELTY_LABELS[value] ?? value;
}

function emptyExtra() {
  return {
    grupoNovedad: [] as Array<string | number>,
    codigoCircuito: '',
    transformadorPdu: '',
  };
}

const { catalog } = useEnergyCatalog();
const { theme, palette, axis, tooltip, legend } = useChartTheme();

const props = defineProps<{
  /** Filtros con los que arranca el panel (ej. el periodo del análisis). */
  initialFilters?: EnergyBiFilters | null;
}>();

const startFilters = () =>
  props.initialFilters ? cloneEnergyBiFilters(props.initialFilters) : emptyEnergyBiFilters();

const draft = ref<EnergyBiFilters>(startFilters());
const draftExtra = reactive(emptyExtra());
let applied: EnergyBiFilters = startFilters();
let appliedExtra = emptyExtra();

const orderBy = ref<string | number>('perdida_estimada_kwh');
const page = ref(1);
const limit = ref(20);

const extraActive = computed(
  () =>
    (draftExtra.grupoNovedad.length > 0 ? 1 : 0) +
    (splitList(draftExtra.codigoCircuito).length > 0 ? 1 : 0) +
    (splitList(draftExtra.transformadorPdu).length > 0 ? 1 : 0),
);

const noveltyOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.gruposNovedad ?? Object.keys(NOVELTY_LABELS)).map((g) => ({
    label: noveltyLabel(g),
    value: g,
  })),
);

const { data, isLoading, error, run } = useEnergyQuery(
  (signal) =>
    energyBiService.getAnomalias(
      applied,
      {
        grupoNovedad: appliedExtra.grupoNovedad,
        codigoCircuito: splitList(appliedExtra.codigoCircuito.toUpperCase()),
        transformadorPdu: splitList(appliedExtra.transformadorPdu.toUpperCase()),
        orderBy: orderBy.value as AnomalyOrderBy,
        limit: limit.value,
        offset: (page.value - 1) * limit.value,
      },
      signal,
    ),
  'No pudimos consultar las anomalías.',
);

function apply() {
  applied = cloneEnergyBiFilters(draft.value);
  appliedExtra = { ...draftExtra, grupoNovedad: [...draftExtra.grupoNovedad] };
  page.value = 1;
  void run();
}

function resetFilters() {
  draft.value = emptyEnergyBiFilters();
  Object.assign(draftExtra, emptyExtra());
  apply();
}

function goToPage(value: number) {
  page.value = value;
  void run();
}

function changeLimit(value: number) {
  limit.value = value;
  page.value = 1;
  void run();
}

watch(orderBy, () => {
  page.value = 1;
  void run();
});

void run();

function statusVariant(status: AnomaliaCriticalZone['status']) {
  if (status === 'critical') return 'danger';
  if (status === 'warning') return 'warning';
  return 'success';
}

function statusLabel(status: AnomaliaCriticalZone['status']) {
  if (status === 'critical') return 'Crítico';
  if (status === 'warning') return 'En observación';
  return 'Normal';
}

const noveltyTable = computed(() => ({
  caption: 'Eventos y pérdidas por grupo de novedad',
  headers: ['Grupo', 'Eventos', '% eventos', 'Pérdida (kWh)'],
  rows: (data.value?.byNoveltyGroup ?? []).map((g) => [
    noveltyLabel(g.grupoNovedad),
    formatInteger(g.totalEvents),
    formatPercent(g.shareEventsPct),
    formatInteger(g.lossesKwh),
  ]),
}));

const noveltyPieOption = computed<EChartsCoreOption>(() => ({
  tooltip: {
    trigger: 'item',
    ...tooltip.value,
    formatter: (p: { name: string; value: number; percent: number }) =>
      `${escapeHtml(p.name)}: ${formatInteger(p.value)} eventos (${p.percent}%)`,
  },
  legend: { bottom: 0, left: 'center', ...legend.value },
  series: [
    {
      type: 'pie',
      radius: ['45%', '70%'],
      center: ['50%', '44%'],
      itemStyle: { borderColor: theme.value.panel, borderWidth: 2 },
      label: { color: theme.value.text, fontSize: 11, formatter: '{d}%' },
      data: (data.value?.byNoveltyGroup ?? []).map((g, i) => ({
        name: noveltyLabel(g.grupoNovedad),
        value: g.totalEvents,
        itemStyle: { color: palette.value[i % palette.value.length] },
      })),
    },
  ],
}));

const noveltyLossOption = computed<EChartsCoreOption>(() => {
  const groups = [...(data.value?.byNoveltyGroup ?? [])].sort((a, b) => a.lossesKwh - b.lossesKwh);
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      ...tooltip.value,
      formatter: (params: Array<{ dataIndex: number }>) => {
        const g = groups[params[0]?.dataIndex ?? 0];
        if (!g) return '';
        return [
          `<strong>${escapeHtml(noveltyLabel(g.grupoNovedad))}</strong>`,
          `Pérdida: ${formatEnergyKwh(g.lossesKwh)}`,
          `Consumo: ${formatEnergyKwh(g.consumptionKwh)}`,
        ].join('<br/>');
      },
    },
    grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
    xAxis: {
      type: 'value',
      ...axis.value,
      axisLabel: { ...axis.value.axisLabel, formatter: (v: number) => formatEnergyKwh(v) },
    },
    yAxis: {
      type: 'category',
      data: groups.map((g) => noveltyLabel(g.grupoNovedad)),
      ...axis.value,
      splitLine: { show: false },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        itemStyle: { color: theme.value.orange, borderRadius: [0, 4, 4, 0] },
        data: groups.map((g) => g.lossesKwh),
      },
    ],
  };
});
</script>

<style scoped>
.table-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.order-select {
  min-width: 200px;
}
</style>
