<template>
  <div class="bi-panel">
    <EnergyFiltersBar
      v-model="draft"
      :loading="isLoading"
      hint="Los filtros de categoría, estrato, área o plan consultan los hechos directamente y pueden tardar ~1 min."
      @apply="apply"
      @reset="resetFilters"
    />

    <EnergyBiMetaLine :meta="data?.meta" :loading="isLoading" />

    <UiErrorState v-if="error" :description="error" @retry="run" />

    <div v-else-if="!data" class="bi-loading" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="skeleton"></div>
    </div>

    <div v-else class="bi-panel" :class="{ 'bi-is-refreshing': isLoading }">
      <section class="bi-kpis" aria-label="Indicadores principales">
        <UiMetricCard
          title="Consumo total"
          :value="formatEnergyKwh(data.kpis.totalConsumptionKwh)"
          :trend-text="`Promedio mensual ${formatEnergyKwh(data.kpis.averageMonthlyConsumptionKwh)} por cliente`"
          color="green"
        >
          <template #icon><IconBolt :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Valor facturado"
          :value="formatCopCompact(data.kpis.totalBilledCop)"
          trend-text="Facturación del periodo"
          color="purple"
        >
          <template #icon><IconCash :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Pérdidas no técnicas"
          :value="formatPercent(data.kpis.nonTechnicalLossesPct)"
          :trend-text="`${formatEnergyKwh(data.kpis.nonTechnicalLossesKwh)} no facturados`"
          :trend-type="data.kpis.nonTechnicalLossesPct > 10 ? 'negative' : 'positive'"
          color="orange"
        >
          <template #icon><IconTrendingDown :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Anomalías detectadas"
          :value="formatInteger(data.kpis.detectedAnomalies)"
          :trend-text="`${formatEnergyKwh(data.kpis.consumptionInAnomalyKwh)} en registros con anomalía`"
          :trend-type="data.kpis.detectedAnomalies > 0 ? 'negative' : 'neutral'"
          color="orange"
        >
          <template #icon><IconAlertTriangle :size="20" stroke-width="2" /></template>
        </UiMetricCard>
      </section>

      <section class="bi-secondary" aria-label="Indicadores complementarios">
        <div class="bi-secondary-item">
          <span>Clientes</span>
          <strong>{{ formatInteger(data.kpis.totalClients) }}</strong>
        </div>
        <div class="bi-secondary-item">
          <span>Registros mensuales</span>
          <strong>{{ formatInteger(data.kpis.totalRecords) }}</strong>
        </div>
        <div class="bi-secondary-item">
          <span>Lecturas estimadas</span>
          <strong>{{ formatInteger(data.kpis.estimatedReadings) }}</strong>
        </div>
        <div class="bi-secondary-item">
          <span>Consumo promedio por cliente</span>
          <strong>{{ formatEnergyKwh(data.kpis.averageConsumptionKwh) }}</strong>
        </div>
      </section>

      <div class="bi-grid">
        <UiCard class="bi-wide">
          <template #header>
            <h2 class="bi-section-title">Consumo vs. facturación</h2>
            <p class="bi-section-subtitle">Energía consumida y facturada por periodo.</p>
          </template>
          <UiChart
            :option="consumptionOption"
            height="320px"
            label="Consumo y facturación por periodo"
            :data-table="periodTable"
          />
        </UiCard>

        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Tendencia de pérdidas</h2>
            <p class="bi-section-subtitle">Porcentaje mensual de pérdidas no técnicas.</p>
          </template>
          <UiChart
            :option="trendOption"
            height="300px"
            label="Tendencia de pérdidas no técnicas"
            :data-table="trendTable"
          />
        </UiCard>

        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Pérdidas por zona</h2>
            <p class="bi-section-subtitle">Energía perdida y porcentaje por zona operativa.</p>
          </template>
          <UiChart
            :option="zonesOption"
            height="300px"
            label="Pérdidas no técnicas por zona"
            :data-table="zonesTable"
          />
        </UiCard>
      </div>

      <UiCard>
        <template #header>
          <h2 class="bi-section-title">Municipios</h2>
          <p class="bi-section-subtitle">Ordenados por energía perdida.</p>
        </template>
        <UiEmptyState
          v-if="municipalities.length === 0"
          title="Sin municipios"
          description="No hay datos para los filtros seleccionados."
        />
        <template v-else>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">Municipio</th>
                  <th scope="col" class="bi-num">Registros</th>
                  <th scope="col" class="bi-num">Consumo</th>
                  <th scope="col" class="bi-num">Facturado</th>
                  <th scope="col" class="bi-num">Anomalías</th>
                  <th scope="col" class="bi-num">Estimadas</th>
                  <th scope="col" class="bi-num">Pérdida</th>
                  <th scope="col" class="bi-num">% Pérdida</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in pagedMunicipalities" :key="`${m.zone}-${m.codigoMunicipio}`">
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ m.municipality }}</span>
                      <span class="bi-cell-sub">{{ m.zone }} · {{ m.codigoMunicipio }}</span>
                    </div>
                  </td>
                  <td class="bi-num">{{ formatInteger(m.records) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(m.consumptionKwh) }}</td>
                  <td class="bi-num">{{ formatCopCompact(m.billedCop) }}</td>
                  <td class="bi-num">{{ formatInteger(m.anomalies) }}</td>
                  <td class="bi-num">{{ formatInteger(m.estimatedReadings) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(m.lossesKwh) }}</td>
                  <td class="bi-num"><strong>{{ formatPercent(m.lossesPct) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="bi-table-footer">
            <UiPagination v-model:page="municipalityPage" :total="municipalities.length" :limit="MUNICIPALITY_LIMIT" />
          </div>
        </template>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { EChartsCoreOption } from 'echarts/core';
import { IconAlertTriangle, IconBolt, IconCash, IconTrendingDown } from '@tabler/icons-vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiChart from '@/components/ui/UiChart.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import EnergyFiltersBar from './EnergyFiltersBar.vue';
import EnergyBiMetaLine from './EnergyBiMetaLine.vue';
import './energy-bi.css';
import {
  escapeHtml,
  periodLabel,
  useChartTheme,
  useEnergyQuery,
} from '@/composables/useEnergyBi';
import {
  cloneEnergyBiFilters,
  emptyEnergyBiFilters,
  energyBiService,
} from '@/services/energy-bi.service';
import type { EnergyBiFilters } from '@/types/energy-bi';
import {
  formatCompactNumber,
  formatCopCompact,
  formatEnergyKwh,
  formatInteger,
  formatPercent,
} from '@/utils/number';

const MUNICIPALITY_LIMIT = 10;

const { theme, axis, tooltip, legend } = useChartTheme();

const props = defineProps<{
  /** Filtros con los que arranca el panel (ej. el periodo del análisis). */
  initialFilters?: EnergyBiFilters | null;
}>();

const startFilters = () =>
  props.initialFilters ? cloneEnergyBiFilters(props.initialFilters) : emptyEnergyBiFilters();

const draft = ref<EnergyBiFilters>(startFilters());
let applied: EnergyBiFilters = startFilters();
const municipalityPage = ref(1);

const { data, isLoading, error, run } = useEnergyQuery(
  (signal) => energyBiService.getResumen(applied, signal),
  'No pudimos consultar el resumen.',
);

function apply() {
  applied = cloneEnergyBiFilters(draft.value);
  municipalityPage.value = 1;
  void run();
}

function resetFilters() {
  draft.value = emptyEnergyBiFilters();
  apply();
}

void run();

const municipalities = computed(() =>
  [...(data.value?.byMunicipality ?? [])].sort((a, b) => b.lossesKwh - a.lossesKwh),
);

const pagedMunicipalities = computed(() => {
  const start = (municipalityPage.value - 1) * MUNICIPALITY_LIMIT;
  return municipalities.value.slice(start, start + MUNICIPALITY_LIMIT);
});

const periodTable = computed(() => ({
  caption: 'Consumo y facturación por periodo',
  headers: ['Periodo', 'Consumo (kWh)', 'Facturado (kWh)', 'Facturado (COP)', 'Clientes'],
  rows: (data.value?.consumptionByPeriod ?? []).map((p) => [
    p.period,
    formatInteger(p.consumptionKwh),
    formatInteger(p.billedKwh),
    formatCopCompact(p.billedCop),
    formatInteger(p.clients),
  ]),
}));

const consumptionOption = computed<EChartsCoreOption>(() => {
  const points = data.value?.consumptionByPeriod ?? [];
  return {
    tooltip: {
      trigger: 'axis',
      ...tooltip.value,
      formatter: (params: Array<{ dataIndex: number }>) => {
        const p = points[params[0]?.dataIndex ?? 0];
        if (!p) return '';
        return [
          `<strong>${escapeHtml(periodLabel(p.period))}</strong>`,
          `Consumo: ${formatEnergyKwh(p.consumptionKwh)}`,
          `Facturado: ${formatEnergyKwh(p.billedKwh)}`,
          `Valor: ${formatCopCompact(p.billedCop)}`,
          `Clientes: ${formatInteger(p.clients)}`,
        ].join('<br/>');
      },
    },
    legend: { top: 0, right: 0, ...legend.value },
    grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: points.map((p) => periodLabel(p.period)),
      ...axis.value,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      ...axis.value,
      axisLabel: { ...axis.value.axisLabel, formatter: (v: number) => formatCompactNumber(v) },
    },
    series: [
      {
        name: 'Consumo',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: { color: theme.value.green, borderRadius: [4, 4, 0, 0] },
        data: points.map((p) => p.consumptionKwh),
      },
      {
        name: 'Facturado',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { width: 2, color: theme.value.blue },
        itemStyle: { color: theme.value.blue },
        data: points.map((p) => p.billedKwh),
      },
    ],
  };
});

const trendTable = computed(() => ({
  caption: 'Tendencia de pérdidas',
  headers: ['Periodo', '% pérdida', 'Pérdida (kWh)'],
  rows: (data.value?.lossTrend ?? []).map((p) => [
    p.period,
    formatPercent(p.lossesPct),
    formatInteger(p.lossesKwh),
  ]),
}));

const trendOption = computed<EChartsCoreOption>(() => {
  const points = data.value?.lossTrend ?? [];
  return {
    tooltip: {
      trigger: 'axis',
      ...tooltip.value,
      formatter: (params: Array<{ dataIndex: number }>) => {
        const p = points[params[0]?.dataIndex ?? 0];
        if (!p) return '';
        return [
          `<strong>${escapeHtml(periodLabel(p.period))}</strong>`,
          `Pérdida: ${formatPercent(p.lossesPct)}`,
          `${formatEnergyKwh(p.lossesKwh)}`,
        ].join('<br/>');
      },
    },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: points.map((p) => periodLabel(p.period)),
      ...axis.value,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      ...axis.value,
      axisLabel: { ...axis.value.axisLabel, formatter: (v: number) => `${v}%` },
    },
    series: [
      {
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { width: 2, color: theme.value.orange },
        itemStyle: { color: theme.value.orange },
        areaStyle: { color: theme.value.orange, opacity: 0.12 },
        data: points.map((p) => p.lossesPct),
      },
    ],
  };
});

const zonesTable = computed(() => ({
  caption: 'Pérdidas por zona',
  headers: ['Zona', 'Municipios', 'Consumo (kWh)', 'Pérdida (kWh)', '% pérdida'],
  rows: (data.value?.lossesByZone ?? []).map((z) => [
    z.zone,
    z.municipalitiesCount,
    formatInteger(z.consumptionKwh),
    formatInteger(z.lossesKwh),
    formatPercent(z.lossesPct),
  ]),
}));

const zonesOption = computed<EChartsCoreOption>(() => {
  const zones = data.value?.lossesByZone ?? [];
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      ...tooltip.value,
      formatter: (params: Array<{ dataIndex: number }>) => {
        const z = zones[params[0]?.dataIndex ?? 0];
        if (!z) return '';
        return [
          `<strong>${escapeHtml(z.zone)}</strong>`,
          `Pérdida: ${formatEnergyKwh(z.lossesKwh)} (${formatPercent(z.lossesPct)})`,
          `Consumo: ${formatEnergyKwh(z.consumptionKwh)}`,
          `Anomalías: ${formatInteger(z.anomalies)}`,
        ].join('<br/>');
      },
    },
    legend: { top: 0, right: 0, ...legend.value },
    grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: zones.map((z) => z.zone),
      ...axis.value,
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: 'value',
        ...axis.value,
        axisLabel: { ...axis.value.axisLabel, formatter: (v: number) => formatCompactNumber(v) },
      },
      {
        type: 'value',
        ...axis.value,
        splitLine: { show: false },
        axisLabel: { ...axis.value.axisLabel, formatter: (v: number) => `${v}%` },
      },
    ],
    series: [
      {
        name: 'Pérdida (kWh)',
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: theme.value.orange, borderRadius: [4, 4, 0, 0] },
        data: zones.map((z) => z.lossesKwh),
      },
      {
        name: '% pérdida',
        type: 'line',
        yAxisIndex: 1,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { width: 2, color: theme.value.purple },
        itemStyle: { color: theme.value.purple },
        data: zones.map((z) => z.lossesPct),
      },
    ],
  };
});
</script>
