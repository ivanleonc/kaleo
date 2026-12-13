<template>
  <div class="bi-panel">
    <EnergyFiltersBar
      v-model="draft"
      :loading="isLoading"
      :extra-active="draftRisk.length > 0 ? 1 : 0"
      hint="El modelo (reglas + Z-score/IQR + Isolation Forest) puede tardar 2–3 minutos."
      @apply="apply"
      @reset="resetFilters"
    >
      <template #extra>
        <UiMultiSelect
          v-model="draftRisk"
          label="Nivel de riesgo"
          placeholder="Todos"
          size="sm"
          :options="RISK_OPTIONS"
        />
      </template>
    </EnergyFiltersBar>

    <EnergyBiMetaLine
      :meta="data?.meta"
      :loading="isLoading"
      loading-text="Ejecutando el modelo de minería… puede tardar unos minutos."
    />

    <UiErrorState v-if="error" :description="error" @retry="run" />

    <div v-else-if="!data" class="bi-loading" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="skeleton"></div>
    </div>

    <div v-else class="bi-panel" :class="{ 'bi-is-refreshing': isLoading }">
      <section class="bi-kpis" aria-label="Resumen ejecutivo">
        <UiMetricCard
          title="Focos de riesgo alto"
          :value="formatInteger(summary.focosRiesgoAlto)"
          :trend-text="`${formatInteger(summary.clientesEnRiesgoAlto)} clientes afectados`"
          trend-type="negative"
          color="orange"
        >
          <template #icon><IconAlertOctagon :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Focos de riesgo medio"
          :value="formatInteger(summary.focosRiesgoMedio)"
          :trend-text="`${formatInteger(summary.focosRiesgoBajo)} de riesgo bajo`"
          color="purple"
        >
          <template #icon><IconAlertTriangle :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Energía en riesgo"
          :value="formatEnergyKwh(summary.energiaEnRiesgoKwh)"
          trend-text="Pérdida estimada de los focos"
          trend-type="negative"
          color="orange"
        >
          <template #icon><IconBolt :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Focos evaluados"
          :value="formatInteger(summary.totalFocosEvaluados)"
          :trend-text="`${formatInteger(data.meta.totalClientsEvaluated)} clientes · ${formatCompactNumber(data.meta.totalRecordsEvaluated)} registros`"
          color="blue"
        >
          <template #icon><IconCpu :size="20" stroke-width="2" /></template>
        </UiMetricCard>
      </section>

      <UiCard>
        <template #header>
          <h2 class="bi-section-title">Zonas más críticas</h2>
          <p class="bi-section-subtitle">Focos por nivel de riesgo y pérdida estimada por zona.</p>
        </template>
        <UiChart
          :option="zonesOption"
          height="300px"
          label="Focos por nivel de riesgo y zona"
          :data-table="zonesTable"
        />
      </UiCard>

      <UiCard>
        <template #header>
          <h2 class="bi-section-title">Ranking de focos críticos</h2>
          <p class="bi-section-subtitle">
            {{ formatInteger(data.pagination.total) }} circuitos/transformadores ordenados por score de riesgo.
          </p>
        </template>

        <UiEmptyState
          v-if="data.focosCriticos.length === 0"
          title="Sin focos"
          description="No hay focos para los filtros seleccionados."
        />

        <template v-else>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <caption class="sr-only">Ranking de focos críticos</caption>
              <thead>
                <tr>
                  <th scope="col">Riesgo</th>
                  <th scope="col">Municipio</th>
                  <th scope="col">Circuito / PDU</th>
                  <th scope="col" class="bi-num">Score</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Pérdida</th>
                  <th scope="col" class="bi-num">Anomalías</th>
                  <th scope="col" class="bi-num">Estimadas</th>
                  <th scope="col">Motivos</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="foco in data.focosCriticos" :key="foco.id">
                  <td>
                    <UiBadge size="sm" :variant="riskVariant(foco.nivelRiesgo)" :label="foco.nivelRiesgo" />
                  </td>
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ foco.nombreMunicipio }}</span>
                      <span class="bi-cell-sub">{{ foco.zona }} · {{ foco.codigoMunicipio }}</span>
                    </div>
                  </td>
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ foco.codigoCircuito }}</span>
                      <span class="bi-cell-sub">{{ foco.transformadorPdu }}</span>
                    </div>
                  </td>
                  <td class="bi-num">
                    <div class="bi-cell-stack">
                      <strong>{{ formatDecimal(foco.scoreRiesgo) }}</strong>
                      <span
                        class="bi-cell-sub"
                        :title="`Dominio ${formatDecimal(foco.scoreDominio)} · Estadístico ${formatDecimal(foco.scoreEstadistico)} · Isolation Forest ${formatDecimal(foco.scoreIsolationForest)}`"
                      >
                        D {{ formatDecimal(foco.scoreDominio, 0) }} · E {{ formatDecimal(foco.scoreEstadistico, 0) }} · IF {{ formatDecimal(foco.scoreIsolationForest, 0) }}
                      </span>
                    </div>
                  </td>
                  <td class="bi-num">{{ formatInteger(foco.clientesTotales) }}</td>
                  <td class="bi-num">
                    <div class="bi-cell-stack">
                      <span>{{ formatEnergyKwh(foco.perdidaEstimadaKwh) }}</span>
                      <span class="bi-cell-sub">{{ formatPercent(foco.perdidaPct) }}</span>
                    </div>
                  </td>
                  <td class="bi-num">
                    <div class="bi-cell-stack">
                      <span>{{ formatInteger(foco.eventosAnomalia) }}</span>
                      <span class="bi-cell-sub">{{ formatPercent(foco.tasaAnomaliaPct) }}</span>
                    </div>
                  </td>
                  <td class="bi-num">
                    <div class="bi-cell-stack">
                      <span>{{ formatInteger(foco.eventosEstimados) }}</span>
                      <span class="bi-cell-sub">{{ formatPercent(foco.tasaEstimadosPct) }}</span>
                    </div>
                  </td>
                  <td class="motives-cell">
                    <details>
                      <summary>{{ foco.motivosPrincipales.length }} motivos</summary>
                      <ul>
                        <li v-for="(motivo, i) in foco.motivosPrincipales" :key="i">{{ motivo }}</li>
                      </ul>
                    </details>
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
import { computed, ref } from 'vue';
import type { EChartsCoreOption } from 'echarts/core';
import {
  IconAlertOctagon,
  IconAlertTriangle,
  IconBolt,
  IconCpu,
} from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiChart from '@/components/ui/UiChart.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import UiMultiSelect from '@/components/ui/UiMultiSelect.vue';
import EnergyFiltersBar from './EnergyFiltersBar.vue';
import EnergyBiMetaLine from './EnergyBiMetaLine.vue';
import './energy-bi.css';
import { useChartTheme, useEnergyQuery } from '@/composables/useEnergyBi';
import {
  cloneEnergyBiFilters,
  emptyEnergyBiFilters,
  energyBiService,
} from '@/services/energy-bi.service';
import type { EnergyBiFilters, RiskLevel } from '@/types/energy-bi';
import type { UiSelectOption } from '@/types/ui';
import {
  formatCompactNumber,
  formatEnergyKwh,
  formatInteger,
  formatPercent,
} from '@/utils/number';

const RISK_OPTIONS: UiSelectOption[] = [
  { label: 'Alto', value: 'ALTO', tone: 'danger' },
  { label: 'Medio', value: 'MEDIO', tone: 'warning' },
  { label: 'Bajo', value: 'BAJO', tone: 'success' },
];

const { theme, axis, tooltip, legend } = useChartTheme();

const draft = ref<EnergyBiFilters>(emptyEnergyBiFilters());
const draftRisk = ref<Array<string | number>>([]);
let applied: EnergyBiFilters = emptyEnergyBiFilters();
let appliedRisk: Array<string | number> = [];
const page = ref(1);
const limit = ref(20);

const { data, isLoading, error, run } = useEnergyQuery(
  (signal) =>
    energyBiService.getFocosCriticos(
      applied,
      {
        nivelRiesgo: appliedRisk,
        limit: limit.value,
        offset: (page.value - 1) * limit.value,
      },
      signal,
    ),
  'No pudimos ejecutar el análisis de focos críticos.',
);

const summary = computed(() => data.value!.resumenEjecutivo);

function apply() {
  applied = cloneEnergyBiFilters(draft.value);
  appliedRisk = [...draftRisk.value];
  page.value = 1;
  void run();
}

function resetFilters() {
  draft.value = emptyEnergyBiFilters();
  draftRisk.value = [];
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

void run();

function riskVariant(level: RiskLevel) {
  if (level === 'ALTO') return 'danger';
  if (level === 'MEDIO') return 'warning';
  return 'success';
}

function formatDecimal(value: number, digits = 1): string {
  return new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

const zonesTable = computed(() => ({
  caption: 'Focos por zona y nivel de riesgo',
  headers: ['Zona', 'Alto', 'Medio', 'Bajo', 'Pérdida (kWh)', 'Score promedio'],
  rows: (data.value?.resumenEjecutivo.zonasMasCriticas ?? []).map((z) => [
    z.zona,
    formatInteger(z.focosAlto),
    formatInteger(z.focosMedio),
    formatInteger(z.focosBajo),
    formatInteger(z.perdidaEstimadaKwh),
    formatDecimal(z.scorePromedio),
  ]),
}));

const zonesOption = computed<EChartsCoreOption>(() => {
  const zones = data.value?.resumenEjecutivo.zonasMasCriticas ?? [];
  const stack = (name: string, color: string, values: number[]) => ({
    name,
    type: 'bar',
    stack: 'focos',
    barMaxWidth: 26,
    itemStyle: { color },
    data: values,
  });
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltip.value },
    legend: { top: 0, right: 0, ...legend.value },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: { type: 'value', ...axis.value },
    yAxis: {
      type: 'category',
      data: zones.map((z) => z.zona),
      ...axis.value,
      splitLine: { show: false },
    },
    series: [
      stack('Alto', theme.value.danger, zones.map((z) => z.focosAlto)),
      stack('Medio', theme.value.warning, zones.map((z) => z.focosMedio)),
      stack('Bajo', theme.value.success, zones.map((z) => z.focosBajo)),
    ],
  };
});
</script>

<style scoped>
.motives-cell {
  min-width: 220px;
  max-width: 360px;
  font-size: var(--text-xs);
}

.motives-cell summary {
  cursor: pointer;
  color: var(--primary);
}

.motives-cell ul {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
  color: var(--text-muted);
  white-space: normal;
}
</style>
