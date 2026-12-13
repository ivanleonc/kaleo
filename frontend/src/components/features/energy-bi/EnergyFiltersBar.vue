<template>
  <UiCard class="filters-card">
    <form class="filters" @submit.prevent="emit('apply')">
      <div class="filters-head">
        <div class="filters-title">
          <IconFilter :size="16" stroke-width="1.8" />
          <span>Filtros</span>
          <UiBadge v-if="activeCount > 0" size="sm" variant="info" :label="`${activeCount} activos`" />
        </div>
        <span v-if="catalogLoading" class="filters-hint">Cargando catálogo…</span>
        <span v-else-if="catalogError" class="filters-hint is-error">{{ catalogError }}</span>
      </div>

      <div class="filters-grid">
        <UiSelect
          v-model="filters.periodFrom"
          label="Periodo desde"
          placeholder="Inicio"
          size="sm"
          :options="periodOptions"
        />
        <UiSelect
          v-model="filters.periodTo"
          label="Periodo hasta"
          placeholder="Fin"
          size="sm"
          :options="periodOptions"
          :error="periodError"
        />
        <UiMultiSelect
          v-model="filters.zona"
          label="Zona"
          placeholder="Todas"
          size="sm"
          :options="zoneOptions"
        />
        <UiMultiSelect
          v-model="filters.codigoMunicipio"
          label="Municipio"
          placeholder="Todos"
          size="sm"
          :options="municipalityOptions"
        />
        <UiMultiSelect
          v-model="filters.categoria"
          label="Categoría"
          placeholder="Todas"
          size="sm"
          :options="categoryOptions"
        />
        <UiMultiSelect
          v-model="filters.estratoNum"
          label="Estrato"
          placeholder="Todos"
          size="sm"
          :options="stratumOptions"
        />
        <UiMultiSelect
          v-model="filters.esUrbano"
          label="Área"
          placeholder="Urbana y rural"
          size="sm"
          :options="areaOptions"
        />
        <UiMultiSelect
          v-model="filters.planComercial"
          label="Plan comercial"
          placeholder="Todos"
          size="sm"
          :options="planOptions"
        />
        <slot name="extra" />
      </div>

      <div class="filters-actions">
        <p v-if="hint" class="filters-hint">{{ hint }}</p>
        <UiButton variant="ghost" size="sm" width="auto" :disabled="loading" @click="emit('reset')">
          <IconFilterOff :size="14" /> Limpiar
        </UiButton>
        <UiButton type="submit" size="sm" width="auto" :loading="loading" :disabled="Boolean(periodError)">
          <IconSearch :size="14" /> Aplicar filtros
        </UiButton>
      </div>
    </form>
  </UiCard>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { IconFilter, IconFilterOff, IconSearch } from '@tabler/icons-vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiMultiSelect from '@/components/ui/UiMultiSelect.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import { useEnergyCatalog } from '@/composables/useEnergyBi';
import { countActiveFilters } from '@/services/energy-bi.service';
import type { EnergyBiFilters } from '@/types/energy-bi';
import type { UiSelectOption } from '@/types/ui';

const props = withDefaults(
  defineProps<{
    loading?: boolean;
    /** Texto de ayuda junto a los botones (ej. tiempos de cálculo). */
    hint?: string;
    /** Filtros adicionales activos fuera de los comunes (para el contador). */
    extraActive?: number;
  }>(),
  { loading: false, hint: '', extraActive: 0 },
);

const emit = defineEmits<{ apply: []; reset: [] }>();
const filters = defineModel<EnergyBiFilters>({ required: true });

const { catalog, catalogLoading, catalogError } = useEnergyCatalog();

const activeCount = computed(() => countActiveFilters(filters.value) + props.extraActive);

const periodOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.periodos ?? []).map((p) => ({
    label: p.label,
    value: String(p.tiempoSk),
    description: `${p.trimestre} ${p.anio}`,
    group: String(p.anio),
  })),
);

const periodError = computed(() => {
  const from = Number(filters.value.periodFrom);
  const to = Number(filters.value.periodTo);
  return from && to && from > to ? 'Debe ser posterior al inicio' : null;
});

const zoneOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.zonas ?? []).map((zona) => ({ label: zona, value: zona })),
);

/**
 * El catálogo repite el municipio por cada zona: se agrupa por código. Si hay
 * zonas elegidas, solo se ofrecen municipios de esas zonas.
 */
const municipalityOptions = computed<UiSelectOption[]>(() => {
  const zonas = new Set(filters.value.zona.map(String));
  const seen = new Map<string, UiSelectOption>();
  for (const m of catalog.value?.municipios ?? []) {
    if (zonas.size > 0 && !zonas.has(m.zona)) continue;
    if (seen.has(m.codigoMunicipio)) continue;
    seen.set(m.codigoMunicipio, {
      label: m.nombreMunicipio,
      value: m.codigoMunicipio,
      description: m.codigoMunicipio,
      keywords: [m.codigoMunicipio],
    });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label, 'es'));
});

const categoryOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.categorias ?? []).map((c) => ({ label: c, value: c })),
);

const stratumOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.estratos ?? []).map((e) => ({ label: e.label, value: String(e.estratoNum) })),
);

const areaOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.esUrbano ?? []).map((a) => ({ label: a.label, value: a.codigo })),
);

const planOptions = computed<UiSelectOption[]>(() =>
  (catalog.value?.planesComerciales ?? []).map((p) => ({ label: p, value: p })),
);

// Al cambiar las zonas se descartan los municipios que ya no pertenecen a ellas.
watch(
  () => [...filters.value.zona],
  () => {
    const valid = new Set(municipalityOptions.value.map((o) => String(o.value)));
    const kept = filters.value.codigoMunicipio.filter((code) => valid.has(String(code)));
    if (kept.length !== filters.value.codigoMunicipio.length) {
      filters.value.codigoMunicipio = kept;
    }
  },
);
</script>

<style scoped>
.filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.filters-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.filters-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
}

.filters-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: var(--space-3);
}

.filters-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.filters-actions .filters-hint {
  margin: 0 auto 0 0;
}

.filters-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.filters-hint.is-error {
  color: var(--color-danger);
}
</style>
