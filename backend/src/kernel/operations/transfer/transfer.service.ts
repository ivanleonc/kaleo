import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { parseTabularMatrix } from '../../../common/import/tabular-import.js';
import { EXPORT_FORMATS, type ExportFile, type ExportFormat } from '../../../common/export/export.types.js';
import {
  userHasPermission,
  type PermissionSubject,
} from '../../../common/guards/permissions.guard.js';
import { EntitlementService } from '../../billing/entitlement.service.js';
import { CompanyRepository } from '../../../company/repositories/company.repository.js';
import { AuditLogService } from '../../../audit/audit-log.service.js';
import { JobsService } from '../../jobs/jobs.service.js';
import { OperationsRepository } from '../operations.repository.js';
import type { OperationRow } from '../operations.types.js';
import {
  applyPlanned,
  countResults,
  DEFAULT_MAX_IMPORT_ROWS,
  matrixToRecords,
  planRecords,
  type HeaderMapping,
  type ImportCounts,
  type RawRecord,
  type RowResult,
} from './import-engine.js';
import { buildDataFile, buildIssuesReport, buildWorkbook } from './transfer-files.js';
import type {
  DataSpec,
  ImportMode,
  ParsedValue,
  ReportExportParams,
  TransferDefinition,
  TransferField,
  TransferFilter,
  TransferScope,
} from './transfer.types.js';

export const TRANSFER_DEFINITIONS = Symbol('TRANSFER_DEFINITIONS');
export const TRANSFER_IMPORT_QUEUE = 'transfer.import';
export const TRANSFER_EXPORT_QUEUE = 'transfer.export';
export const WORKBOOK_RESOURCE = 'workbook';

export const IMPORT_MODES: ImportMode[] = ['create', 'upsert', 'update'];
export type ExportLayout = 'report' | 'data';

/** Vista previa: cuántas filas de detalle se devuelven. */
const PREVIEW_ROWS = 300;
/** Detalle de filas guardado en el resultado de una importación. */
const RESULT_ROWS = 200;

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

export interface ExportRequest {
  layout: ExportLayout;
  format: ExportFormat;
  filters?: Record<string, string | undefined>;
  columns?: string[];
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface CatalogResource {
  key: string;
  label: string;
  description: string;
  group: string;
  report: { columns: Array<{ id: string; header: string }>; filters: TransferFilter[] } | null;
  data: {
    canExport: boolean;
    modes: ImportMode[];
    keyHint: string;
    maxRows: number;
    importNotice: string | null;
    fields: Array<Omit<TransferField, 'aliases' | 'width'>>;
  } | null;
}

export interface ImportPreview {
  resource: string;
  mode: ImportMode;
  fileName: string;
  totalRows: number;
  headers: HeaderMapping;
  counts: ImportCounts;
  rows: RowResult[];
  truncated: boolean;
}

@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);
  private readonly definitions: Map<string, TransferDefinition>;

  constructor(
    @Inject(TRANSFER_DEFINITIONS) definitions: TransferDefinition[],
    private readonly repository: OperationsRepository,
    private readonly jobs: JobsService,
    private readonly entitlements: EntitlementService,
    private readonly companies: CompanyRepository,
    private readonly audit: AuditLogService,
  ) {
    this.definitions = new Map(definitions.map((definition) => [definition.key, definition]));
  }

  // ─── Catálogo y acceso ────────────────────────────────────────────────────

  private async moduleIncluded(companyId: string, definition: TransferDefinition): Promise<boolean> {
    if (!definition.moduleCode) return true;
    try {
      return await this.entitlements.isModuleIncluded(companyId, definition.moduleCode);
    } catch (error) {
      this.logger.warn(`No se pudo verificar el módulo ${definition.moduleCode}: ${(error as Error).message}`);
      return false;
    }
  }

  private allowedModes(user: PermissionSubject, companyId: string, spec: DataSpec): ImportMode[] {
    const canCreate = userHasPermission(user, companyId, spec.createPermission);
    const canUpdate = userHasPermission(user, companyId, spec.updatePermission);
    return (spec.modes ?? IMPORT_MODES).filter((mode) =>
      mode === 'create' ? canCreate : mode === 'update' ? canUpdate : canCreate && canUpdate,
    );
  }

  async catalog(user: PermissionSubject, companyId: string): Promise<{ resources: CatalogResource[]; workbook: boolean }> {
    const resources: CatalogResource[] = [];
    for (const definition of this.definitions.values()) {
      if (!(await this.moduleIncluded(companyId, definition))) continue;

      const report =
        definition.report && userHasPermission(user, companyId, definition.report.permission)
          ? { columns: definition.report.columns, filters: definition.report.filters ?? [] }
          : null;

      let data: CatalogResource['data'] = null;
      if (definition.data) {
        const spec = definition.data;
        const canExport = userHasPermission(user, companyId, spec.readPermission);
        const modes = this.allowedModes(user, companyId, spec);
        if (canExport || modes.length > 0) {
          data = {
            canExport,
            modes,
            keyHint: spec.keyHint,
            maxRows: spec.maxRows ?? DEFAULT_MAX_IMPORT_ROWS,
            importNotice: spec.importNotice ?? null,
            fields: spec.fields.map(({ aliases: _aliases, width: _width, ...field }) => field),
          };
        }
      }

      if (report || data) {
        resources.push({
          key: definition.key,
          label: definition.label,
          description: definition.description,
          group: definition.group,
          report,
          data,
        });
      }
    }
    return { resources, workbook: resources.some((r) => r.data?.canExport) };
  }

  private async resolve(companyId: string, key: string): Promise<TransferDefinition> {
    const definition = this.definitions.get(key);
    if (!definition || !(await this.moduleIncluded(companyId, definition))) {
      throw new NotFoundException('Recurso no disponible para importar o exportar');
    }
    return definition;
  }

  private async resolveData(
    user: PermissionSubject,
    companyId: string,
    key: string,
    need: 'read' | ImportMode,
  ): Promise<TransferDefinition & { data: DataSpec }> {
    const definition = await this.resolve(companyId, key);
    if (!definition.data) throw new BadRequestException(`${definition.label} no admite importación`);
    const spec = definition.data;
    const allowed =
      need === 'read'
        ? userHasPermission(user, companyId, spec.readPermission)
        : this.allowedModes(user, companyId, spec).includes(need);
    if (!allowed) {
      throw new ForbiddenException(
        need === 'read'
          ? `No tienes permiso para ver ${definition.label.toLowerCase()}`
          : `No tienes permiso para ${need === 'update' ? 'actualizar' : 'crear'} ${definition.label.toLowerCase()}`,
      );
    }
    return definition as TransferDefinition & { data: DataSpec };
  }

  // ─── Plantilla ────────────────────────────────────────────────────────────

  async template(
    user: PermissionSubject,
    scope: TransferScope,
    key: string,
    format: ExportFormat,
  ): Promise<ExportFile> {
    const definition = await this.resolve(scope.companyId, key);
    if (!definition.data) throw new BadRequestException(`${definition.label} no admite importación`);
    if (this.allowedModes(user, scope.companyId, definition.data).length === 0) {
      throw new ForbiddenException(`No tienes permiso para importar ${definition.label.toLowerCase()}`);
    }
    const ctx = format === 'xlsx' ? await definition.data.loadContext(scope) : null;
    return buildDataFile(definition, [], format, {
      template: true,
      references: ctx ? (definition.data.referenceLists?.(ctx) ?? []) : [],
    });
  }

  // ─── Importación ──────────────────────────────────────────────────────────

  private async readFile(definition: TransferDefinition & { data: DataSpec }, file: UploadedFile) {
    if (!file?.buffer?.length) throw new BadRequestException('Falta el archivo');
    const matrix = await parseTabularMatrix(file, {
      sheetName: definition.sheetName,
      keepRowNumbers: true,
    });
    return matrixToRecords(matrix, definition.data.fields, definition.data.maxRows ?? DEFAULT_MAX_IMPORT_ROWS);
  }

  async preview(
    user: PermissionSubject,
    scope: TransferScope,
    key: string,
    file: UploadedFile,
    mode: ImportMode,
  ): Promise<ImportPreview> {
    const definition = await this.resolveData(user, scope.companyId, key, mode);
    const { mapping, records } = await this.readFile(definition, file);
    const ctx = await definition.data.loadContext(scope);
    const planned = mapping.missingRequired.length > 0 && mode !== 'update'
      ? []
      : await planRecords(definition.data, records, mode, ctx, scope);
    const results = planned.map((item) => item.result);
    // Errores primero: es lo que hay que corregir.
    const ordered = [
      ...results.filter((r) => r.action === 'error'),
      ...results.filter((r) => r.action !== 'error'),
    ];
    return {
      resource: key,
      mode,
      fileName: file.originalname,
      totalRows: records.length,
      headers: mapping,
      counts: countResults(results),
      rows: ordered.slice(0, PREVIEW_ROWS),
      truncated: ordered.length > PREVIEW_ROWS,
    };
  }

  async requestImport(
    user: PermissionSubject,
    scope: TransferScope,
    key: string,
    file: UploadedFile,
    mode: ImportMode,
  ): Promise<OperationRow> {
    const definition = await this.resolveData(user, scope.companyId, key, mode);
    const { mapping, records } = await this.readFile(definition, file);
    if (mapping.missingRequired.length > 0 && mode !== 'update') {
      throw new BadRequestException(`Faltan columnas obligatorias: ${mapping.missingRequired.join(', ')}`);
    }

    const extension = file.originalname.toLowerCase().split('.').pop() ?? null;
    const operation = await this.repository.create(scope.companyId, scope.actorId, 'import', key, extension, {
      mode,
      fileName: file.originalname,
      rows: records.length,
    });
    await this.enqueue(operation, TRANSFER_IMPORT_QUEUE, scope, { resource: key, mode, records }, 1);
    return operation;
  }

  /** Job: vuelve a planear con datos frescos y aplica fila por fila. */
  async runImport(operation: OperationRow, payload: Record<string, unknown>, scope: TransferScope): Promise<string> {
    const definition = await this.resolve(scope.companyId, operation.resource);
    if (!definition.data) throw new Error(`${definition.label} no admite importación`);
    const mode = IMPORT_MODES.includes(payload.mode as ImportMode) ? (payload.mode as ImportMode) : 'create';
    const records = (Array.isArray(payload.records) ? payload.records : []) as RawRecord[];

    await this.repository.updateProgress(operation.id, { processed: 0, total: records.length });
    const ctx = await definition.data.loadContext(scope);
    const planned = await planRecords(definition.data, records, mode, ctx, scope);
    const results = await applyPlanned(definition.data, planned, ctx, scope, (processed) =>
      this.repository.updateProgress(operation.id, { processed, total: records.length }),
    );

    const counts = countResults(results);
    const byRow = new Map(records.map((record) => [record.row, record.values]));
    const issues = results
      .filter((result) => result.action === 'error' || result.action === 'skip')
      .map((result) => ({ values: byRow.get(result.row) ?? {}, result }));
    const report = issues.length > 0 ? await buildIssuesReport(definition, issues) : null;

    await this.repository.markReady(operation.id, {
      filename: report?.filename ?? null,
      contentType: report?.contentType ?? null,
      data: report?.buffer ?? null,
      summary: {
        mode,
        total: records.length,
        counts,
        // Compatibilidad con el historial anterior.
        created: counts.create,
        updated: counts.update,
        skipped: counts.skip,
        failed: counts.error,
        rows: [
          ...results.filter((r) => r.action === 'error'),
          ...results.filter((r) => r.action === 'skip'),
        ].slice(0, RESULT_ROWS),
      },
    });

    await this.audit.log({
      companyId: scope.companyId,
      userId: scope.actorId,
      action: 'DATA_IMPORTED',
      entityType: 'Operation',
      entityId: operation.id,
      newValues: {
        resource: operation.resource,
        resourceLabel: definition.label,
        mode,
        fileName: (operation.params as { fileName?: string } | null)?.fileName ?? null,
        total: records.length,
        created: counts.create,
        updated: counts.update,
        skipped: counts.skip,
        failed: counts.error,
      },
      responseStatus: 200,
      source: 'job',
      actorType: 'user',
      actorId: scope.actorId,
    });

    const parts = [
      counts.create ? `${counts.create} creados` : '',
      counts.update ? `${counts.update} actualizados` : '',
      counts.skip ? `${counts.skip} omitidos` : '',
      counts.error ? `${counts.error} con error` : '',
    ].filter(Boolean);
    return `Importación de ${definition.label.toLowerCase()}: ${parts.join(', ') || 'sin cambios'}`;
  }

  // ─── Exportación ──────────────────────────────────────────────────────────

  async requestExport(
    user: PermissionSubject,
    scope: TransferScope,
    key: string,
    request: ExportRequest,
  ): Promise<OperationRow> {
    if (!EXPORT_FORMATS.includes(request.format)) throw new BadRequestException('Formato no soportado');
    if (key === WORKBOOK_RESOURCE) return this.requestWorkbook(user, scope, request.columns);

    const definition = await this.resolve(scope.companyId, key);
    if (request.layout === 'data') {
      await this.resolveData(user, scope.companyId, key, 'read');
    } else {
      if (!definition.report) throw new BadRequestException(`${definition.label} no tiene reporte`);
      if (!userHasPermission(user, scope.companyId, definition.report.permission)) {
        throw new ForbiddenException(`No tienes permiso para exportar ${definition.label.toLowerCase()}`);
      }
    }

    const params = { ...request, filters: cleanFilters(request.filters) };
    const operation = await this.repository.create(
      scope.companyId,
      scope.actorId,
      'export',
      key,
      request.format,
      params,
    );
    await this.enqueue(operation, TRANSFER_EXPORT_QUEUE, scope, { resource: key, ...params });
    return operation;
  }

  /** `resources` vacío = todos los recursos con datos que el usuario puede ver. */
  private async requestWorkbook(
    user: PermissionSubject,
    scope: TransferScope,
    resources?: string[],
  ): Promise<OperationRow> {
    const { resources: available } = await this.catalog(user, scope.companyId);
    const keys = available
      .filter((r) => r.data?.canExport)
      .map((r) => r.key)
      .filter((k) => !resources?.length || resources.includes(k));
    if (keys.length === 0) throw new ForbiddenException('No tienes datos para incluir en la copia');

    const operation = await this.repository.create(
      scope.companyId,
      scope.actorId,
      'export',
      WORKBOOK_RESOURCE,
      'xlsx',
      { layout: 'data', format: 'xlsx', columns: keys },
    );
    await this.enqueue(operation, TRANSFER_EXPORT_QUEUE, scope, {
      resource: WORKBOOK_RESOURCE,
      resources: keys,
    });
    return operation;
  }

  /** Repite una exportación con los mismos parámetros. */
  async retry(user: PermissionSubject, scope: TransferScope, id: string): Promise<OperationRow> {
    const previous = await this.repository.get(scope.companyId, scope.actorId, id);
    if (!previous) throw new NotFoundException('Operación no encontrada');
    if (previous.kind === 'import') {
      throw new BadRequestException('Para repetir una importación vuelve a subir el archivo');
    }
    const params = (previous.params ?? {}) as Partial<ExportRequest>;
    if (previous.resource === WORKBOOK_RESOURCE) {
      return this.requestWorkbook(user, scope, params.columns);
    }
    return this.requestExport(user, scope, previous.resource, {
      layout: params.layout === 'data' ? 'data' : 'report',
      format: (previous.format as ExportFormat) ?? 'xlsx',
      filters: params.filters,
      columns: params.columns,
      sortBy: params.sortBy,
      sortDir: params.sortDir,
    });
  }

  /** Job de exportación (reporte, datos o copia completa). */
  async runExport(operation: OperationRow, payload: Record<string, unknown>, scope: TransferScope): Promise<ExportFile> {
    if (operation.resource === WORKBOOK_RESOURCE) {
      const keys = (Array.isArray(payload.resources) ? payload.resources : []) as string[];
      const sheets: Array<{ definition: TransferDefinition; rows: Array<Record<string, ParsedValue>> }> = [];
      for (const key of keys) {
        const definition = this.definitions.get(key);
        if (!definition?.data) continue;
        const ctx = await definition.data.loadContext(scope);
        sheets.push({ definition, rows: await definition.data.exportRows(scope, ctx) });
      }
      const company = await this.companies.findById(scope.companyId);
      return buildWorkbook(sheets, company?.name ?? 'la empresa');
    }

    const definition = await this.resolve(scope.companyId, operation.resource);
    const format = (operation.format === 'csv' ? 'csv' : 'xlsx') as ExportFormat;

    if (payload.layout === 'data') {
      if (!definition.data) throw new Error(`${definition.label} no tiene formato de datos`);
      const ctx = await definition.data.loadContext(scope);
      const rows = await definition.data.exportRows(scope, ctx);
      return buildDataFile(definition, rows, format, {
        template: false,
        references: definition.data.referenceLists?.(ctx) ?? [],
      });
    }

    if (!definition.report) throw new Error(`${definition.label} no tiene reporte`);
    const params: ReportExportParams = {
      format,
      filters: (payload.filters ?? {}) as Record<string, string | undefined>,
      columns: Array.isArray(payload.columns) ? (payload.columns as string[]) : undefined,
      sortBy: typeof payload.sortBy === 'string' ? payload.sortBy : undefined,
      sortDir: payload.sortDir === 'desc' ? 'desc' : payload.sortDir === 'asc' ? 'asc' : undefined,
    };
    return definition.report.generate(scope, params);
  }

  labelFor(resource: string): string {
    if (resource === WORKBOOK_RESOURCE) return 'Copia completa';
    return this.definitions.get(resource)?.label ?? resource;
  }

  private async enqueue(
    operation: OperationRow,
    queue: string,
    scope: TransferScope,
    payload: Record<string, unknown>,
    maxAttempts?: number,
  ): Promise<void> {
    try {
      await this.jobs.enqueue({
        companyId: scope.companyId,
        queue,
        maxAttempts,
        payload: { ...payload, operationId: operation.id, userId: scope.actorId },
      });
    } catch (error) {
      await this.repository.markFailed(operation.id, (error as Error).message);
      throw error;
    }
  }
}

function cleanFilters(filters?: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(filters ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '',
    ),
  );
}
