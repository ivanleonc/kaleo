<template>
  <div class="bi-panel">
    <EnergyFiltersBar
      v-model="draft"
      :loading="isLoading"
      hint="El perfilamiento de segmentos tarifarios puede tardar 1–2 minutos."
      @apply="apply"
      @reset="resetFilters"
    />

    <EnergyBiMetaLine
      :meta="data?.meta"
      :loading="isLoading"
      loading-text="Perfilando segmentos tarifarios… puede tardar unos minutos."
    />

    <UiErrorState v-if="error" :description="error" @retry="run" />

    <div v-else-if="!data" class="bi-loading" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="skeleton"></div>
    </div>

    <div v-else class="bi-panel" :class="{ 'bi-is-refreshing': isLoading }">
      <section class="bi-kpis" aria-label="Resumen comparativo">
        <UiMetricCard
          title="Segmentos tarifarios"
          :value="formatInteger(resumen.totalSegmentos)"
          trend-text="Tipo · estrato · área · plan"
          color="blue"
        >
          <template #icon><IconCategory :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Clientes"
          :value="formatInteger(resumen.totalClientes)"
          :trend-text="`Consumo ${formatEnergyKwh(resumen.consumoTotalKwh)}`"
          color="green"
        >
          <template #icon><IconUsers :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Facturado"
          :value="formatCopCompact(resumen.montoFacturadoTotalCop)"
          trend-text="Monto total del periodo"
          color="purple"
        >
          <template #icon><IconCash :size="20" stroke-width="2" /></template>
        </UiMetricCard>
        <UiMetricCard
          title="Tarifa efectiva global"
          :value="`${formatCop(resumen.tarifaEfectivaGlobalCopKwh)}/kWh`"
          trend-text="Facturado ÷ consumo"
          color="orange"
          is-text
        >
          <template #icon><IconReceipt :size="20" stroke-width="2" /></template>
        </UiMetricCard>
      </section>

      <div class="bi-grid">
        <UiCard v-for="block in comparisons" :key="block.key">
          <template #header>
            <h2 class="bi-section-title">{{ block.title }}</h2>
            <p class="bi-section-subtitle">{{ block.subtitle }}</p>
          </template>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">{{ block.column }}</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Tarifa</th>
                  <th scope="col" class="bi-num">% Anomalía</th>
                  <th scope="col" class="bi-num">Pérdida</th>
                  <th scope="col" class="bi-num">% Fact.</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in block.rows" :key="row.clave">
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">{{ prettify(row.clave) }}</span>
                      <span class="bi-cell-sub">{{ row.segmentos }} segmentos</span>
                    </div>
                  </td>
                  <td class="bi-num">{{ formatInteger(row.clientes) }}</td>
                  <td class="bi-num">{{ formatCop(row.tarifaEfectivaCopKwh) }}</td>
                  <td class="bi-num">{{ formatPercent(row.tasaAnomaliaPct) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(row.perdidaEstimadaKwh) }}</td>
                  <td class="bi-num"><strong>{{ formatPercent(row.participacionFacturacionPct) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </UiCard>
      </div>

      <UiCard>
        <template #header>
          <div class="table-header">
            <div>
              <h2 class="bi-section-title">Perfiles tarifarios</h2>
              <p class="bi-section-subtitle">
                {{ formatInteger(filteredProfiles.length) }} perfiles con prioridad comercial/operativa.
              </p>
            </div>
            <div class="priority-select">
              <UiMultiSelect
                v-model="priorityFilter"
                label="Prioridad"
                placeholder="Todas"
                size="sm"
                :options="priorityOptions"
              />
            </div>
          </div>
        </template>

        <UiEmptyState
          v-if="filteredProfiles.length === 0"
          title="Sin perfiles"
          description="No hay perfiles para los filtros seleccionados."
        />

        <template v-else>
          <div class="bi-table-wrap">
            <table class="ui-table">
              <thead>
                <tr>
                  <th scope="col">Perfil</th>
                  <th scope="col">Prioridad</th>
                  <th scope="col">Esquema</th>
                  <th scope="col" class="bi-num">Clientes</th>
                  <th scope="col" class="bi-num">Consumo/cliente</th>
                  <th scope="col" class="bi-num">Tarifa efectiva</th>
                  <th scope="col" class="bi-num">Brecha</th>
                  <th scope="col" class="bi-num">% Anomalía</th>
                  <th scope="col" class="bi-num">% Fact.</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in pagedProfiles" :key="p.segmentoId">
                  <td>
                    <div class="bi-cell-stack">
                      <span class="bi-cell-main">
                        {{ p.tipoUsuarioMacro }}{{ p.estratoNum !== null ? ` · E${p.estratoNum}` : '' }} · {{ p.areaLabel }}
                      </span>
                      <span class="bi-cell-sub">{{ p.planComercial }}</span>
                    </div>
                  </td>
                  <td>
                    <UiBadge
                      size="sm"
                      :variant="priorityVariant(p.prioridadComercialOperativa)"
                      :label="prettify(p.prioridadComercialOperativa)"
                      :title="p.justificacionPrioridad"
                    />
                  </td>
                  <td>{{ prettify(p.tipoEsquemaTarifario) }}</td>
                  <td class="bi-num">{{ formatInteger(p.totalClientes) }}</td>
                  <td class="bi-num">{{ formatEnergyKwh(p.consumoPromedioClienteKwh) }}</td>
                  <td class="bi-num">{{ formatCop(p.tarifaEfectivaCopKwh) }}</td>
                  <td class="bi-num" :class="{ 'is-negative': p.brechaTarifariaCopKwh < 0 }">
                    {{ formatCop(p.brechaTarifariaCopKwh) }}
                  </td>
                  <td class="bi-num">{{ formatPercent(p.tasaAnomaliaPct) }}</td>
                  <td class="bi-num"><strong>{{ formatPercent(p.participacionFacturacionPct) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="bi-table-footer">
            <UiPagination v-model:page="profilePage" :total="filteredProfiles.length" :limit="PROFILE_LIMIT" />
          </div>
        </template>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IconCash, IconCategory, IconReceipt, IconUsers } from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import UiMetricCard from '@/components/ui/UiMetricCard.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import UiMultiSelect from '@/components/ui/UiMultiSelect.vue';
import EnergyFiltersBar from './EnergyFiltersBar.vue';
import EnergyBiMetaLine from './EnergyBiMetaLine.vue';
import './energy-bi.css';
import { useEnergyQuery } from '@/composables/useEnergyBi';
import {
  cloneEnergyBiFilters,
  emptyEnergyBiFilters,
  energyBiService,
} from '@/services/energy-bi.service';
import type { EnergyBiFilters } from '@/types/energy-bi';
import type { UiSelectOption } from '@/types/ui';
import {
  formatCop,
  formatCopCompact,
  formatEnergyKwh,
  formatInteger,
  formatPercent,
} from '@/utils/number';

const PROFILE_LIMIT = 15;

const draft = ref<EnergyBiFilters>(emptyEnergyBiFilters());
let applied: EnergyBiFilters = emptyEnergyBiFilters();
const priorityFilter = ref<Array<string | number>>([]);
const profilePage = ref(1);

const { data, isLoading, error, run } = useEnergyQuery(
  (signal) => energyBiService.getSegmentacion(applied, signal),
  'No pudimos ejecutar la segmentación tarifaria.',
);

const resumen = computed(() => data.value!.resumenComparativo);

function apply() {
  applied = cloneEnergyBiFilters(draft.value);
  profilePage.value = 1;
  void run();
}

function resetFilters() {
  draft.value = emptyEnergyBiFilters();
  priorityFilter.value = [];
  apply();
}

void run();

watch(priorityFilter, () => {
  profilePage.value = 1;
});

function prettify(value: string): string {
  const text = value.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function priorityVariant(value: string) {
  if (value.startsWith('CRITICA')) return 'danger';
  if (value.startsWith('ESTRATEGICA')) return 'info';
  if (value.startsWith('SUBSIDIADA')) return 'warning';
  return 'neutral';
}

const comparisons = computed(() => {
  const r = data.value?.resumenComparativo;
  if (!r) return [];
  return [
    {
      key: 'prioridad',
      title: 'Prioridad comercial/operativa',
      subtitle: 'Clasificación de los segmentos por prioridad.',
      column: 'Prioridad',
      rows: r.distribucionPrioridad,
    },
    {
      key: 'area',
      title: 'Urbano vs. rural',
      subtitle: 'Comparativa por área.',
      column: 'Área',
      rows: r.comparativaArea,
    },
    {
      key: 'tipo',
      title: 'Tipo de usuario',
      subtitle: 'Residencial frente a no residencial.',
      column: 'Tipo',
      rows: r.comparativaTipoUsuario,
    },
    {
      key: 'esquema',
      title: 'Esquema tarifario',
      subtitle: 'Subsidio, contribución o neutro.',
      column: 'Esquema',
      rows: r.comparativaEsquemaTarifario,
    },
  ];
});

const priorityOptions = computed<UiSelectOption[]>(() =>
  (data.value?.resumenComparativo.distribucionPrioridad ?? []).map((p) => ({
    label: prettify(p.clave),
    value: p.clave,
  })),
);

const filteredProfiles = computed(() => {
  const all = data.value?.perfiles ?? [];
  const selected = new Set(priorityFilter.value.map(String));
  return selected.size > 0
    ? all.filter((p) => selected.has(p.prioridadComercialOperativa))
    : all;
});

const pagedProfiles = computed(() => {
  const start = (profilePage.value - 1) * PROFILE_LIMIT;
  return filteredProfiles.value.slice(start, start + PROFILE_LIMIT);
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

.priority-select {
  min-width: 220px;
}

.is-negative {
  color: var(--color-danger);
}
</style>
