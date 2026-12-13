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
    zona: '',
    codigoMunicipio: '',
    categoria: '',
    estratoNum: '',
    esUrbano: '',
    planComercial: '',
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

function isFilled(value: unknown): value is string | number {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.trim() !== '';
}

/** Convierte el formulario de filtros a query params, omitiendo los vacíos. */
export function toQueryParams(
  filters: EnergyBiFilters,
  extra: Record<string, unknown> = {},
): EnergyBiQueryParams {
  const params: EnergyBiQueryParams = {};
  for (const [key, name] of Object.entries(FILTER_PARAM_NAMES)) {
    const value = filters[key as keyof EnergyBiFilters];
    if (isFilled(value)) params[name] = typeof value === 'string' ? value.trim() : value;
  }
  for (const [name, value] of Object.entries(extra)) {
    if (isFilled(value)) params[name] = typeof value === 'string' ? value.trim() : value;
  }
  return params;
}

/** Cuenta cuántos filtros comunes están activos. */
export function countActiveFilters(filters: EnergyBiFilters): number {
  return Object.values(filters).filter(isFilled).length;
}

async function get<T>(path: string, params: EnergyBiQueryParams, signal?: AbortSignal): Promise<T> {
  const response = await energyClient.get<T>(path, { params, signal });
  return response.data;
}

export interface AnomaliasQuery {
  grupoNovedad?: string | number;
  codigoCircuito?: string;
  transformadorPdu?: string;
  orderBy?: AnomalyOrderBy;
  limit?: number;
  offset?: number;
}

export interface FocosCriticosQuery {
  nivelRiesgo?: RiskLevel | '';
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
