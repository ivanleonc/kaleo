/**
 * Contratos de la API analítica de Django (BI Energía Cauca).
 * Las respuestas ya vienen en camelCase, así que se consumen tal cual.
 */

/** Filtros comunes de dashboard y minería (valores de formulario). */
export type EnergyBiMultiValue = Array<string | number>;

export interface EnergyBiFilters {
  /** Rango de periodos (YYYYMM): un solo valor por extremo. */
  periodFrom: string | number;
  periodTo: string | number;
  /** Filtros categóricos: admiten varios valores. */
  zona: EnergyBiMultiValue;
  codigoMunicipio: EnergyBiMultiValue;
  categoria: EnergyBiMultiValue;
  estratoNum: EnergyBiMultiValue;
  esUrbano: EnergyBiMultiValue;
  planComercial: EnergyBiMultiValue;
}

export type EnergyBiQueryParams = Record<string, string | number | Array<string | number>>;

// ---------- Catálogo de filtros ----------

export interface CatalogPeriod {
  tiempoSk: number;
  anio: number;
  mes: number;
  periodoCodigo: string;
  trimestre: string;
  label: string;
}

export interface CatalogMunicipality {
  codigoMunicipio: string;
  nombreMunicipio: string;
  zona: string;
}

export interface EnergyBiCatalog {
  periodos: CatalogPeriod[];
  zonas: string[];
  municipios: CatalogMunicipality[];
  categorias: string[];
  estratos: { estratoNum: number; label: string }[];
  planesComerciales: string[];
  esUrbano: { codigo: string; label: string }[];
  gruposNovedad: string[];
}

// ---------- Meta común ----------

export interface EnergyBiMeta {
  source?: string;
  periodFrom: number | null;
  periodTo: number | null;
  periodFromLabel: string | null;
  periodToLabel: string | null;
  appliedFilters: Record<string, unknown>;
  lastBatch?: {
    loteId: number;
    fileName: string;
    processedAt: string;
    rowsProcessed: number;
  } | null;
}

export interface EnergyBiPagination {
  total: number;
  limit: number;
  offset: number;
}

// ---------- Resumen ----------

export interface ResumenKpis {
  totalClients: number;
  totalRecords: number;
  totalConsumptionKwh: number;
  averageConsumptionKwh: number;
  averageMonthlyConsumptionKwh: number;
  totalBilledCop: number;
  detectedAnomalies: number;
  estimatedReadings: number;
  consumptionInAnomalyKwh: number;
  nonTechnicalLossesKwh: number;
  nonTechnicalLossesPct: number;
}

export interface ResumenPeriodPoint {
  tiempoSk: number;
  period: string;
  periodoCodigo: string;
  clients: number;
  records: number;
  billedKwh: number;
  consumptionKwh: number;
  billedCop: number;
  anomalies: number;
  estimatedReadings: number;
  lossesKwh: number;
  lossesPct: number;
}

export interface ResumenLossPoint {
  tiempoSk: number;
  period: string;
  lossesKwh: number;
  lossesPct: number;
}

export interface ResumenZone {
  zone: string;
  municipalitiesCount: number;
  records: number;
  consumptionKwh: number;
  billedCop: number;
  anomalies: number;
  estimatedReadings: number;
  lossesKwh: number;
  lossesPct: number;
}

export interface ResumenMunicipality {
  zone: string;
  codigoMunicipio: string;
  municipality: string;
  records: number;
  consumptionKwh: number;
  billedCop: number;
  anomalies: number;
  estimatedReadings: number;
  lossesKwh: number;
  lossesPct: number;
}

export interface DashboardResumen {
  meta: EnergyBiMeta;
  kpis: ResumenKpis;
  consumptionByPeriod: ResumenPeriodPoint[];
  lossTrend: ResumenLossPoint[];
  lossesByZone: ResumenZone[];
  byMunicipality: ResumenMunicipality[];
}

// ---------- Rentabilidad ----------

export interface RentabilidadTotals {
  totalClients: number;
  totalConsumptionKwh: number;
  totalBilledCop: number;
  averageEffectiveRateCopKwh: number;
}

export interface RentabilidadSegment {
  label: string;
  value: number;
  consumptionKwh: number;
  billedCop: number;
  shareBilledPct: number;
}

export interface RentabilidadUserType {
  tipoUsuarioMacro: string;
  clients: number;
  consumptionKwh: number;
  billedCop: number;
  effectiveRateCopKwh: number;
}

export interface RentabilidadUrbanRural {
  esUrbano: string;
  label: string;
  clients: number;
  consumptionKwh: number;
  billedCop: number;
  effectiveRateCopKwh: number;
}

export interface RentabilidadTariffSegment {
  segmentoTarifa: string;
  estratoNum: number | null;
  porcentajeAjuste: number;
  tipoAjuste: string;
  avgAppliedRateCopKwh: number;
  clients: number;
  consumptionKwh: number;
  billedCop: number;
  effectiveRateCopKwh: number;
}

export interface RentabilidadBreakdownItem extends RentabilidadTariffSegment {
  tipoUsuarioMacro: string;
  categoria: string;
  esUrbano: string;
}

export interface DashboardRentabilidad {
  meta: EnergyBiMeta;
  totals: RentabilidadTotals;
  clientsBySegment: RentabilidadSegment[];
  byUserType: RentabilidadUserType[];
  byUrbanRural: RentabilidadUrbanRural[];
  byTariffSegment: RentabilidadTariffSegment[];
  breakdown: RentabilidadBreakdownItem[];
}

// ---------- Anomalías ----------

export type AnomalyOrderBy =
  | 'perdida_estimada_kwh'
  | 'total_eventos'
  | 'clientes_afectados'
  | 'consumo_facturado_kwh';

export interface AnomaliasSummary {
  totalCriticalFoci: number;
  totalEvents: number;
  totalConsumptionKwh: number;
  totalEstimatedLossKwh: number;
  totalBilledCop: number;
}

export interface AnomaliaNoveltyGroup {
  grupoNovedad: string;
  totalEvents: number;
  shareEventsPct: number;
  consumptionKwh: number;
  lossesKwh: number;
  billedCop: number;
}

export interface AnomaliaCriticalZone {
  id: string;
  zone: string;
  codigoMunicipio: string;
  municipality: string;
  codigoCircuito: string;
  transformadorPdu: string;
  grupoNovedad: string;
  status: 'critical' | 'warning' | 'normal';
  totalEvents: number;
  clients: number;
  consumptionKwh: number;
  lossesKwh: number;
  lossesPct: number;
  billedCop: number;
  periodsCount: number;
}

export interface DashboardAnomalias {
  meta: EnergyBiMeta;
  summary: AnomaliasSummary;
  byNoveltyGroup: AnomaliaNoveltyGroup[];
  pagination: EnergyBiPagination;
  criticalZones: AnomaliaCriticalZone[];
}

// ---------- Minería: focos críticos ----------

export type RiskLevel = 'ALTO' | 'MEDIO' | 'BAJO';

export interface MiningZoneSummary {
  zona: string;
  focosAlto: number;
  focosMedio: number;
  focosBajo: number;
  perdidaEstimadaKwh: number;
  scorePromedio: number;
}

export interface FocoCritico {
  id: string;
  zona: string;
  codigoMunicipio: string;
  nombreMunicipio: string;
  codigoCircuito: string;
  transformadorPdu: string;
  nivelRiesgo: RiskLevel;
  scoreRiesgo: number;
  scoreDominio: number;
  scoreEstadistico: number;
  scoreIsolationForest: number;
  zscorePerdida: number;
  esOutlierIqr: boolean;
  clientesTotales: number;
  totalRegistros: number;
  periodosActivos: number;
  consumoFacturadoKwh: number;
  perdidaEstimadaKwh: number;
  perdidaPct: number;
  montoFacturadoPesos: number;
  eventosAnomalia: number;
  tasaAnomaliaPct: number;
  eventosEstimados: number;
  tasaEstimadosPct: number;
  registrosCeroNegativo: number;
  tasaCeroNegativoPct: number;
  novedadPredominante: string;
  motivosPrincipales: string[];
}

export interface MineriaFocosCriticos {
  meta: EnergyBiMeta & {
    algorithm: string;
    totalClientsEvaluated: number;
    totalRecordsEvaluated: number;
  };
  resumenEjecutivo: {
    totalFocosEvaluados: number;
    focosRiesgoAlto: number;
    focosRiesgoMedio: number;
    focosRiesgoBajo: number;
    energiaEnRiesgoKwh: number;
    clientesEnRiesgoAlto: number;
    zonasMasCriticas: MiningZoneSummary[];
  };
  pagination: EnergyBiPagination;
  focosCriticos: FocoCritico[];
}

// ---------- Minería: segmentación tarifaria ----------

export interface SegmentacionComparativa {
  clave: string;
  segmentos: number;
  clientes: number;
  consumoKwh: number;
  montoFacturadoCop: number;
  tarifaEfectivaCopKwh: number;
  tasaAnomaliaPct: number;
  perdidaEstimadaKwh: number;
  participacionFacturacionPct: number;
}

export interface PerfilTarifario {
  segmentoId: string;
  tipoUsuarioMacro: string;
  estratoNum: number | null;
  esUrbano: string;
  areaLabel: string;
  planComercial: string;
  tipoEsquemaTarifario: string;
  porcentajeAjustePromedio: number;
  totalClientes: number;
  totalRegistros: number;
  consumoTotalKwh: number;
  consumoPromedioClienteKwh: number;
  montoFacturadoTotalCop: number;
  valorFacturadoPromedioClienteCop: number;
  tarifaEfectivaCopKwh: number;
  tarifaTeoricaPromedioCopKwh: number;
  brechaTarifariaCopKwh: number;
  participacionConsumoPct: number;
  participacionFacturacionPct: number;
  totalAnomalias: number;
  tasaAnomaliaPct: number;
  totalEstimados: number;
  tasaEstimadosPct: number;
  perdidaEstimadaKwh: number;
  perdidaPct: number;
  prioridadComercialOperativa: string;
  justificacionPrioridad: string;
}

export interface MineriaSegmentacion {
  meta: EnergyBiMeta;
  resumenComparativo: {
    totalSegmentos: number;
    totalClientes: number;
    consumoTotalKwh: number;
    montoFacturadoTotalCop: number;
    tarifaEfectivaGlobalCopKwh: number;
    distribucionPrioridad: SegmentacionComparativa[];
    comparativaArea: SegmentacionComparativa[];
    comparativaTipoUsuario: SegmentacionComparativa[];
    comparativaEsquemaTarifario: SegmentacionComparativa[];
  };
  perfiles: PerfilTarifario[];
}
