import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { IS_ENERGY_MOCK } from '@/api/energy-api';
import { energyBiService } from '@/services/energy-bi.service';
import { useTheme } from '@/composables/useTheme';
import { apiErrorMessage } from '@/utils/error';
import type { EnergyBiCatalog } from '@/types/energy-bi';

function isCanceled(error: unknown): boolean {
  return (
    (error as { code?: string })?.code === 'ERR_CANCELED' ||
    (error as { name?: string })?.name === 'CanceledError'
  );
}

// ---------- Catálogo de filtros (cacheado para toda la sesión) ----------

const catalog = shallowRef<EnergyBiCatalog | null>(null);
const catalogLoading = ref(false);
const catalogError = ref<string | null>(null);
let catalogPromise: Promise<void> | null = null;

export function useEnergyCatalog() {
  const load = (force = false): Promise<void> => {
    if (IS_ENERGY_MOCK) return Promise.resolve();
    if (catalog.value && !force) return Promise.resolve();
    if (catalogPromise && !force) return catalogPromise;

    catalogLoading.value = true;
    catalogError.value = null;
    catalogPromise = energyBiService
      .getCatalog()
      .then((data) => {
        catalog.value = data;
      })
      .catch((err: unknown) => {
        catalogError.value = apiErrorMessage(err, 'No pudimos cargar el catálogo de filtros.');
      })
      .finally(() => {
        catalogLoading.value = false;
        catalogPromise = null;
      });
    return catalogPromise;
  };

  void load();

  return { catalog, catalogLoading, catalogError, reloadCatalog: () => load(true) };
}

// ---------- Consulta con cancelación de peticiones viejas ----------

export function useEnergyQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  fallbackError = 'No pudimos consultar la API de energía.',
) {
  const data = shallowRef<T | null>(null);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  let controller: AbortController | null = null;

  const run = async (): Promise<void> => {
    if (IS_ENERGY_MOCK) {
      error.value =
        'La API de energía no está configurada (VITE_ENERGY_API_URL). No hay datos para mostrar.';
      return;
    }
    controller?.abort();
    const current = new AbortController();
    controller = current;
    isLoading.value = true;
    error.value = null;

    try {
      const result = await fetcher(current.signal);
      if (controller === current) data.value = result;
    } catch (err: unknown) {
      if (controller !== current || isCanceled(err)) return;
      error.value = apiErrorMessage(err, fallbackError);
    } finally {
      if (controller === current) {
        isLoading.value = false;
        controller = null;
      }
    }
  };

  onBeforeUnmount(() => controller?.abort());

  return { data, isLoading, error, run };
}

// ---------- Tema compartido de gráficos ----------

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2025-07" → "jul 25". */
export function periodLabel(period: string): string {
  const [year = '', month = ''] = period.split('-');
  const monthLabel = MONTHS[Number(month) - 1] ?? month;
  return `${monthLabel} ${year.slice(-2)}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function useChartTheme() {
  const { isDarkMode } = useTheme();

  const theme = computed(() => {
    const dark = isDarkMode.value;
    return {
      text: cssVar('--text-muted', dark ? '#c7c7c7' : '#6b7280'),
      textStrong: cssVar('--text-main', dark ? '#f5f5f5' : '#111827'),
      grid: cssVar('--border', dark ? '#333333' : '#e5e7eb'),
      panel: cssVar('--bg-card', dark ? '#1f1f1f' : '#ffffff'),
      green: cssVar('--accent-green', '#1c9c5a'),
      blue: cssVar('--accent-blue', '#1c53ba'),
      orange: cssVar('--accent-orange', '#c05a16'),
      purple: cssVar('--accent-purple', '#561cba'),
      warning: cssVar('--color-warning', '#ba7b1c'),
      danger: cssVar('--color-danger', '#ba1c29'),
      success: cssVar('--color-success', '#1cbaa5'),
    };
  });

  const palette = computed(() => [
    theme.value.blue,
    theme.value.green,
    theme.value.orange,
    theme.value.purple,
    theme.value.warning,
    theme.value.success,
    theme.value.danger,
  ]);

  const axis = computed(() => ({
    axisLine: { lineStyle: { color: theme.value.grid } },
    axisTick: { show: false },
    axisLabel: { color: theme.value.text, fontSize: 11 },
    splitLine: { lineStyle: { color: theme.value.grid, type: 'dashed' as const } },
  }));

  const tooltip = computed(() => ({
    backgroundColor: theme.value.panel,
    borderColor: theme.value.grid,
    borderWidth: 1,
    textStyle: { color: theme.value.textStrong, fontSize: 12 },
  }));

  const legend = computed(() => ({
    textStyle: { color: theme.value.text, fontSize: 11 },
    itemWidth: 12,
    itemHeight: 8,
  }));

  return { theme, palette, axis, tooltip, legend };
}
