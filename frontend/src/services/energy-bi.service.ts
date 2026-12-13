import { energyClient } from '@/api/energy-api';
import type {
  AnomalyOrderBy,
  DashboardAnomalias,
  DashboardRentabilidad,
  DashboardResumen,
  EnergyBiCatalog,
  EnergyBiFilters,
  EnergyBiQueryParams,
  MineriaFocosCriticos,
  MineriaSegmentacion,
  RiskLevel,
} from '@/types/energy-bi';

export function emptyEnergyBiFilters(): EnergyBiFilters {
  return {
    periodFrom: '',
    periodTo: '',
    zona: [],
    codigoMunicipio: [],
    categoria: [],
    estratoNum: [],
    esUrbano: [],
    planComercial: [],
  };
}

/** Copia profunda del formulario (los arreglos no se comparten). */
export function cloneEnergyBiFilters(filters: EnergyBiFilters): EnergyBiFilters {
  return {
    ...filters,
    zona: [...filters.zona],
    codigoMunicipio: [...filters.codigoMunicipio],
    categoria: [...filters.categoria],
    estratoNum: [...filters.estratoNum],
    esUrbano: [...filters.esUrbano],
    planComercial: [...filters.planComercial],
  };
}

const FILTER_PARAM_NAMES: Record<keyof EnergyBiFilters, string> = {
  periodFrom: 'period_from',
  periodTo: 'period_to',
  zona: 'zona',
  codigoMunicipio: 'codigo_municipio',
  categoria: 'categoria',
  estratoNum: 'estrato_num',
  esUrbano: 'es_urbano',
  planComercial: 'plan_comercial',
};

type ParamValue = string | number | Array<string | number>;

/** Normaliza un valor de filtro; devuelve `null` si está vacío. */
function normalizeValue(value: unknown): ParamValue | null {
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (typeof item === 'string' ? item.trim() : item))
      .filter(
        (item): item is string | number =>
          (typeof item === 'string' && item !== '') ||
          (typeof item === 'number' && Number.isFinite(item)),
      );
    return items.length > 0 ? [...new Set(items)] : null;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.trim() !== '' ? value.trim() : null;
  return null;
}

/** "16111, 41102" → ["16111", "41102"] (para campos de texto multivalor). */
export function splitList(value: string): string[] {
  return value
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Convierte el formulario de filtros a query params, omitiendo los vacíos.
 * Los arreglos se envían como parámetro repetido (`zona=A&zona=B`).
 */
export function toQueryParams(
  filters: EnergyBiFilters,
  extra: Record<string, unknown> = {},
): EnergyBiQueryParams {
  const params: EnergyBiQueryParams = {};
  for (const [key, name] of Object.entries(FILTER_PARAM_NAMES)) {
    const value = normalizeValue(filters[key as keyof EnergyBiFilters]);
    if (value !== null) params[name] = value;
  }
  for (const [name, raw] of Object.entries(extra)) {
    const value = normalizeValue(raw);
    if (value !== null) params[name] = value;
  }
  return params;
}

/** Serializa arreglos como parámetros repetidos, que es lo que entiende Django. */
export function serializeQueryParams(params: EnergyBiQueryParams): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      search.append(name, String(item));
    }
  }
  return search.toString();
}

/** Cuenta cuántos filtros comunes están activos (un filtro multivalor cuenta una vez). */
export function countActiveFilters(filters: EnergyBiFilters): number {
  return Object.values(filters).filter((value) => normalizeValue(value) !== null).length;
}

async function get<T>(path: string, params: EnergyBiQueryParams, signal?: AbortSignal): Promise<T> {
  const response = await energyClient.get<T>(path, {
    params,
    paramsSerializer: { serialize: (p) => serializeQueryParams(p as EnergyBiQueryParams) },
    signal,
  });
  return response.data;
}

export interface AnomaliasQuery {
  grupoNovedad?: Array<string | number>;
  codigoCircuito?: string[];
  transformadorPdu?: string[];
  orderBy?: AnomalyOrderBy;
  limit?: number;
  offset?: number;
}

export interface FocosCriticosQuery {
  nivelRiesgo?: Array<RiskLevel | string | number>;
  limit?: number;
  offset?: number;
}

export const energyBiService = {
  getCatalog(signal?: AbortSignal) {
    return get<EnergyBiCatalog>('/dashboard/filtros/', {}, signal);
  },

  getResumen(filters: EnergyBiFilters, signal?: AbortSignal) {
    return get<DashboardResumen>('/dashboard/resumen/', toQueryParams(filters), signal);
  },

  getRentabilidad(filters: EnergyBiFilters, signal?: AbortSignal) {
    return get<DashboardRentabilidad>('/dashboard/rentabilidad/', toQueryParams(filters), signal);
  },

  getAnomalias(filters: EnergyBiFilters, query: AnomaliasQuery = {}, signal?: AbortSignal) {
    return get<DashboardAnomalias>(
      '/dashboard/anomalias/',
      toQueryParams(filters, {
        grupo_novedad: query.grupoNovedad,
        codigo_circuito: query.codigoCircuito,
        transformador_pdu: query.transformadorPdu,
        order_by: query.orderBy,
        limit: query.limit,
        offset: query.offset,
      }),
      signal,
    );
  },

  getFocosCriticos(filters: EnergyBiFilters, query: FocosCriticosQuery = {}, signal?: AbortSignal) {
    return get<MineriaFocosCriticos>(
      '/mineria/focos-criticos/',
      toQueryParams(filters, {
        nivel_riesgo: query.nivelRiesgo,
        limit: query.limit,
        offset: query.offset,
      }),
      signal,
    );
  },

  getSegmentacion(filters: EnergyBiFilters, signal?: AbortSignal) {
    return get<MineriaSegmentacion>(
      '/mineria/segmentacion-tarifaria/',
      toQueryParams(filters),
      signal,
    );
  },
};
