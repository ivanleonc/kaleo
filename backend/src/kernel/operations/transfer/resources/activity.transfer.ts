import { Injectable } from '@nestjs/common';
import { AnalysesService, ANALYTICS_MODULE_CODE } from '../../../../analyses/analyses.service.js';
import { ANALYSIS_EXPORT_COLUMNS } from '../../../../analyses/analysis-export.columns.js';
import { AuditLogService } from '../../../../audit/audit-log.service.js';
import { AUDIT_EXPORT_COLUMNS } from '../../../../audit/audit-export.columns.js';
import { AUDIT_CATEGORIES, auditCategoryLabel } from '../../../../audit/audit-filters.js';
import { Permissions } from '../../../../common/constants/permissions.js';
import type { ReportExportParams, TransferDefinition, TransferScope } from '../transfer.types.js';
import { SEARCH_FILTER } from './shared.js';

/** Solo exportación: reutiliza el exportador del módulo sin cambiar su lógica. */
@Injectable()
export class AnalysesTransfer implements TransferDefinition {
  readonly key = 'analyses';
  readonly label = 'Análisis';
  readonly description = 'Historial de análisis con su estado y resultados principales.';
  readonly group = 'Actividad';
  readonly moduleCode = ANALYTICS_MODULE_CODE;
  readonly sheetName = 'Análisis';
  readonly fileBase = 'analisis';

  constructor(private readonly analyses: AnalysesService) {}

  readonly report = {
    permission: Permissions.ANALYSES.READ,
    columns: ANALYSIS_EXPORT_COLUMNS.map(({ id, header }) => ({ id, header })),
    filters: [SEARCH_FILTER],
    generate: (scope: TransferScope, params: ReportExportParams) =>
      this.analyses.exportAnalyses(
        scope.companyId,
        { search: params.filters.search },
        { sortBy: params.sortBy ?? 'created_at', sortDir: params.sortDir ?? 'desc' },
        params.format,
        params.columns,
      ),
  };
}

@Injectable()
export class AuditTransfer implements TransferDefinition {
  readonly key = 'audit';
  readonly label = 'Auditoría';
  readonly description = 'Quién hizo qué y cuándo. Por defecto, los cambios de los últimos 30 días.';
  readonly group = 'Actividad';
  readonly sheetName = 'Auditoría';
  readonly fileBase = 'auditoria';

  constructor(private readonly audit: AuditLogService) {}

  readonly report = {
    permission: Permissions.AUDIT.READ,
    columns: AUDIT_EXPORT_COLUMNS.map(({ id, header }) => ({ id, header })),
    filters: [
      {
        key: 'category',
        label: 'Área',
        type: 'select' as const,
        options: AUDIT_CATEGORIES.map((value) => ({ value, label: auditCategoryLabel(value) })),
      },
      {
        key: 'kind',
        label: 'Incluir',
        type: 'select' as const,
        options: [
          { value: 'changes', label: 'Solo cambios' },
          { value: 'all', label: 'Cambios y consultas' },
        ],
      },
      { key: 'from', label: 'Desde', type: 'date' as const },
      { key: 'to', label: 'Hasta', type: 'date' as const },
    ],
    generate: (scope: TransferScope, params: ReportExportParams) =>
      this.audit.exportLogs({
        companyId: scope.companyId,
        userId: params.filters.userId,
        from: params.filters.from,
        to: params.filters.to,
        kind: (params.filters.kind as 'changes' | 'all' | undefined) ?? 'changes',
        category: params.filters.category as never,
        search: params.filters.search,
        format: params.format,
        columns: params.columns,
      }),
  };
}
