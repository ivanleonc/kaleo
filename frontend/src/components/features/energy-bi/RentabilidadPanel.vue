<template>
  <div class="bi-panel">
    <EnergyFiltersBar
      v-model="draft"
      :loading="isLoading"
      hint="Filtrar por zona, municipio o plan consulta los hechos directamente y puede tardar más."
      @apply="apply"
      @reset="resetFilters"
    />

    <EnergyBiMetaLine :meta="data?.meta" :loading="isLoading" />

    <UiErrorState v-if="error" :description="error" @retry="run" />

    <div v-else-if="!data" class="bi-loading" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="skeleton"></div>
    </div>

    <div v-else class="bi-panel" :class="{ 'bi-is-refreshing': isLoading }">
      <section class="bi-kpis" aria-label="Totales de rentabilidad">
        <UiMetricCard
          title="Valor facturado"
          :value="formatCopCompact(data.totals.totalBilledCop)"
          trend-text="Facturación total del periodo"
          color="purple"
        >
          <template #icon><IconCash :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Tarifa efectiva promedio"
          :value="`${formatCop(data.totals.averageEffectiveRateCopKwh)}/kWh`"
          trend-text="Facturado ÷ consumo"
          color="blue"
          is-text
        >
          <template #icon><IconReceipt :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Consumo total"
          :value="formatEnergyKwh(data.totals.totalConsumptionKwh)"
          trend-text="Energía facturada"
          color="green"
        >
          <template #icon><IconBolt :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Clientes"
          :value="formatInteger(data.totals.totalClients)"
          trend-text="Clientes únicos"
          color="orange"
        >
          <template #icon><IconUsers :size="20" stroke-width="2" /></template>
        </UiMetricCard>
      </section>

      <div class="bi-grid">
        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Clientes por segmento</h2>
            <p class="bi-section-subtitle">Distribución de clientes y participación en la facturación.</p>
          </template>
          <UiChart
            :option="segmentsOption"
            height="320px"
            label="Clientes por segmento"
            :data-table="segmentsTable"
          />
        </UiCard>

        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Tarifa por segmento tarifario</h2>
            <p class="bi-section-subtitle">Tarifa efectiva vs. tarifa aplicada promedio (COP/kWh).</p>
          </template>
          <UiChart
            :option="tariffOption"
            height="320px"
            label="Tarifa efectiva por segmento tarifario"
            :data-table="tariffTable"
          />
        </UiCard>

        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Por tipo de usuario</h2>
          </template>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">Tipo</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Consumo</th>
                  <th scope="col" class="bi-num">Facturado</th>
                  <th scope="col" class="bi-num">Tarifa efectiva</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in data.byUserType" :key="row.tipoUsuarioMacro">
                  <td>{{ row.tipoUsuarioMacro }}</td>
                  <td class="bi-num">{{ formatInteger(row.clients) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(row.consumptionKwh) }}</td>
                  <td class="bi-num">{{ formatCopCompact(row.billedCop) }}</td>
                  <td class="bi-num">{{ formatCop(row.effectiveRateCopKwh) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </UiCard>

        <UiCard>
          <template #header>
            <h2 class="bi-section-title">Urbano vs. rural</h2>
          </template>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">Área</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Consumo</th>
                  <th scope="col" class="bi-num">Facturado</th>
                  <th scope="col" class="bi-num">Tarifa efectiva</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in data.byUrbanRural" :key="row.esUrbano">
                  <td>{{ row.label }}</td>
                  <td class="bi-num">{{ formatInteger(row.clients) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(row.consumptionKwh) }}</td>
                  <td class="bi-num">{{ formatCopCompact(row.billedCop) }}</td>
                  <td class="bi-num">{{ formatCop(row.effectiveRateCopKwh) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </UiCard>
      </div>

      <UiCard>
        <template #header>
          <h2 class="bi-section-title">Desglose tarifario</h2>
          <p class="bi-section-subtitle">
            Segmento, categoría, estrato y área con subsidio o contribución aplicada.
          </p>
        </template>
        <UiEmptyState
          v-if="data.breakdown.length === 0"
          title="Sin datos"
          description="No hay desglose para los filtros seleccionados."
        />
        <template v-else>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">Segmento</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Área</th>
                  <th scope="col">Ajuste</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Consumo</th>
                  <th scope="col" class="bi-num">Facturado</th>
                  <th scope="col" class="bi-num">Tarifa aplicada</th>
                  <th scope="col" class="bi-num">Tarifa efectiva</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in pagedBreakdown" :key="`${row.segmentoTarifa}-${row.categoria}-${row.esUrbano}-${index}`">
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ row.segmentoTarifa }}</span>
                      <span class="bi-cell-sub">{{ row.tipoUsuarioMacro }}</span>
                    </div>
                  </td>
                  <td>{{ row.categoria }}</td>
                  <td>{{ areaLabel(row.esUrbano) }}</td>
                  <td>
                    <UiBadge
                      size="sm"
                      :variant="adjustVariant(row.tipoAjuste)"
                      :label="`${row.tipoAjuste} ${formatSignedPct(row.porcentajeAjuste)}`"
                    />
                  </td>
                  <td class="bi-num">{{ formatInteger(row.clients) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(row.consumptionKwh) }}</td>
                  <td class="bi-num">{{ formatCopCompact(row.billedCop) }}</td>
                  <td class="bi-num">{{ formatCop(row.avgAppliedRateCopKwh) }}</td>
                  <td class="bi-num"><strong>{{ formatCop(row.effectiveRateCopKwh) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="bi-table-footer">
            <UiPagination
              v-model:page="breakdownPage"
              :total="data.breakdown.length"
              :limit="BREAKDOWN_LIMIT"
            />
          </div>
        </template>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { EChartsCoreOption } from 'echarts/core';
import { IconBolt, IconCash, IconReceipt, IconUsers } from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiChart from '@/components/ui/UiChart.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import EnergyFiltersBar from './EnergyFiltersBar.vue';
import EnergyBiMetaLine from './EnergyBiMetaLine.vue';
import './energy-bi.css';
import { escapeHtml, useChartTheme, useEnergyQuery } from '@/composables/useEnergyBi';
import {
  cloneEnergyBiFilters,
  emptyEnergyBiFilters,
  energyBiService,
} from '@/services/energy-bi.service';
import type { EnergyBiFilters } from '@/types/energy-bi';
import {
  formatCop,
  formatCopCompact,
  formatEnergyKwh,
  formatInteger,
  formatPercent,
} from '@/utils/number';

const BREAKDOWN_LIMIT = 10;

const { theme, palette, axis, tooltip, legend } = useChartTheme();

const props = defineProps<{
  /** Filtros con los que arranca el panel (ej. el periodo del análisis). */
  initialFilters?: EnergyBiFilters | null;
}>();

const startFilters = () =>
  props.initialFilters ? cloneEnergyBiFilters(props.initialFilters) : emptyEnergyBiFilters();

const draft = ref<EnergyBiFilters>(startFilters());
let applied: EnergyBiFilters = startFilters();
const breakdownPage = ref(1);

const { data, isLoading, error, run } = useEnergyQuery(
  (signal) => energyBiService.getRentabilidad(applied, signal),
  'No pudimos consultar la rentabilidad tarifaria.',
);

function apply() {
  applied = cloneEnergyBiFilters(draft.value);
  breakdownPage.value = 1;
  void run();
}

function resetFilters() {
  draft.value = emptyEnergyBiFilters();
  apply();
}

void run();

const pagedBreakdown = computed(() => {
  const start = (breakdownPage.value - 1) * BREAKDOWN_LIMIT;
  return (data.value?.breakdown ?? []).slice(start, start + BREAKDOWN_LIMIT);
});

function areaLabel(code: string): string {
  if (['Y', 'S', '1'].includes(code)) return 'Urbano';
  if (['N', '0'].includes(code)) return 'Rural';
  return code || '—';
}

function adjustVariant(tipo: string) {
  if (tipo === 'SUBSIDIO') return 'info';
  if (tipo === 'CONTRIBUCION') return 'warning';
  return 'neutral';
}

function formatSignedPct(value: number): string {
  if (!value) return '';
  const pct = Math.abs(value) <= 1 ? value * 100 : value;
  return `${pct > 0 ? '+' : ''}${formatPercent(pct, 0)}`;
}

const segmentsTable = computed(() => ({
  caption: 'Clientes por segmento',
  headers: ['Segmento', 'Clientes', 'Consumo', 'Facturado', '% facturación'],
  rows: (data.value?.clientsBySegment ?? []).map((s) => [
    s.label,
    formatInteger(s.value),
    formatEnergyKwh(s.consumptionKwh),
    formatCopCompact(s.billedCop),
    formatPercent(s.shareBilledPct),
  ]),
}));

const segmentsOption = computed<EChartsCoreOption>(() => {
  const segments = data.value?.clientsBySegment ?? [];
  return {
    tooltip: {
      trigger: 'item',
      ...tooltip.value,
      formatter: (p: { dataIndex: number; percent: number }) => {
        const s = segments[p.dataIndex];
        if (!s) return '';
        return [
          `<strong>${escapeHtml(s.label)}</strong>`,
          `Clientes: ${formatInteger(s.value)} (${p.percent}%)`,
          `Facturado: ${formatCopCompact(s.billedCop)} (${formatPercent(s.shareBilledPct)})`,
        ].join('<br/>');
      },
    },
    legend: { bottom: 0, left: 'center', type: 'scroll', ...legend.value },
    series: [
      {
        type: 'pie',
        radius: ['45%', '70%'],
        center: ['50%', '44%'],
        itemStyle: { borderColor: theme.value.panel, borderWidth: 2 },
        label: { color: theme.value.text, fontSize: 11, formatter: '{d}%' },
        data: segments.map((s, i) => ({
          name: s.label,
          value: s.value,
          itemStyle: { color: palette.value[i % palette.value.length] },
        })),
      },
    ],
  };
});

const tariffTable = computed(() => ({
  caption: 'Tarifa por segmento tarifario',
  headers: ['Segmento', 'Ajuste', 'Tarifa aplicada', 'Tarifa efectiva', 'Clientes'],
  rows: (data.value?.byTariffSegment ?? []).map((t) => [
    t.segmentoTarifa,
    t.tipoAjuste,
    formatCop(t.avgAppliedRateCopKwh),
    formatCop(t.effectiveRateCopKwh),
    formatInteger(t.clients),
  ]),
}));

const tariffOption = computed<EChartsCoreOption>(() => {
  const rows = data.value?.byTariffSegment ?? [];
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltip.value },
    legend: { top: 0, right: 0, ...legend.value },
    grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map((r) => r.segmentoTarifa),
      ...axis.value,
      axisLabel: { ...axis.value.axisLabel, interval: 0, rotate: rows.length > 6 ? 30 : 0 },
      splitLine: { show: false },
    },
    yAxis: { type: 'value', ...axis.value },
    series: [
      {
        name: 'Tarifa efectiva',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: theme.value.blue, borderRadius: [4, 4, 0, 0] },
        data: rows.map((r) => Math.round(r.effectiveRateCopKwh)),
      },
      {
        name: 'Tarifa aplicada',
        type: 'line',
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: theme.value.orange },
        itemStyle: { color: theme.value.orange },
        data: rows.map((r) => Math.round(r.avgAppliedRateCopKwh)),
      },
    ],
  };
});
</script>
