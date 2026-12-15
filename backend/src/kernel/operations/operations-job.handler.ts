import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { JobRow } from '../jobs/jobs.types.js';
import {
  BRANCH_IMPORT_JOB_QUEUE,
  EXPORT_JOB_QUEUE,
  OperationsService,
  REPORT_JOB_QUEUE,
} from './operations.service.js';
import type { OperationRow } from './operations.types.js';
import {
  TRANSFER_EXPORT_QUEUE,
  TRANSFER_IMPORT_QUEUE,
  TransferService,
} from './transfer/transfer.service.js';
import type { RawRecord } from './transfer/import-engine.js';

/** Las importaciones procesan fila por fila: necesitan más de 60 s. */
const IMPORT_TIMEOUT_MS = 9 * 60_000;
const EXPORT_TIMEOUT_MS = 5 * 60_000;

@Injectable()
export class OperationsJobHandler implements OnModuleInit {
  private readonly logger = new Logger(OperationsJobHandler.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly operations: OperationsService,
    private readonly transfer: TransferService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    const exportOptions = { timeoutMs: EXPORT_TIMEOUT_MS };
    this.jobs.registerHandler(TRANSFER_EXPORT_QUEUE, (job) => this.handleExport(job), exportOptions);
    this.jobs.registerHandler(TRANSFER_IMPORT_QUEUE, (job) => this.handleImport(job), {
      timeoutMs: IMPORT_TIMEOUT_MS,
    });
    // Colas anteriores: jobs que quedaron encolados antes del centro de
    // importación/exportación se procesan con el motor nuevo.
    this.jobs.registerHandler(EXPORT_JOB_QUEUE, (job) => this.handleExport(job, { layout: 'report' }), exportOptions);
    this.jobs.registerHandler(
      REPORT_JOB_QUEUE,
      (job) => this.handleExport(job, { layout: 'report', sortBy: 'created_at', sortDir: 'desc' }, 'analyses'),
      exportOptions,
    );
    this.jobs.registerHandler(BRANCH_IMPORT_JOB_QUEUE, (job) => this.handleLegacyBranchImport(job), {
      timeoutMs: IMPORT_TIMEOUT_MS,
    });
  }

  private async loadOperation(job: JobRow): Promise<OperationRow> {
    const operationId = job.payload.operationId;
    if (typeof operationId !== 'string') throw new Error('Job sin operationId');
    const operation = await this.operations.getForWorker(operationId);
    if (operation.company_id !== job.company_id) {
      throw new Error('La operación no pertenece a la empresa del job');
    }
    return operation;
  }

  private scope(operation: OperationRow) {
    return { companyId: operation.company_id, actorId: operation.user_id };
  }

  private async handleExport(
    job: JobRow,
    defaults: Record<string, unknown> = {},
    resourceOverride?: string,
  ): Promise<void> {
    const loaded = await this.loadOperation(job);
    const operation = resourceOverride ? { ...loaded, resource: resourceOverride } : loaded;
    await this.operations.markProcessing(operation.id);
    try {
      const file = await this.transfer.runExport(operation, { ...defaults, ...job.payload }, this.scope(operation));
      await this.operations.markReady(operation.id, {
        filename: file.filename,
        contentType: file.contentType,
        data: file.buffer,
      });
      await this.notify(operation, 'operation.completed', 'Exportación lista', `Tu archivo ${file.filename} está listo para descargar`);
    } catch (error) {
      await this.fail(operation, error, 'Exportación');
      throw error;
    }
  }

  private async handleImport(job: JobRow): Promise<void> {
    const operation = await this.loadOperation(job);
    await this.operations.markProcessing(operation.id);
    try {
      const summary = await this.transfer.runImport(operation, job.payload, this.scope(operation));
      await this.notify(operation, 'operation.completed', 'Importación terminada', summary);
    } catch (error) {
      await this.fail(operation, error, 'Importación');
      throw error;
    }
  }

  /** Payload anterior: `rows` con claves en inglés (name, city…). */
  private async handleLegacyBranchImport(job: JobRow): Promise<void> {
    const rows = Array.isArray(job.payload.rows) ? job.payload.rows : [];
    const records: RawRecord[] = rows.map((raw, index) => ({
      row: index + 2,
      values: Object.fromEntries(
        Object.entries(raw as Record<string, unknown>)
          .filter(([, value]) => typeof value === 'string' && value.trim())
          .map(([key, value]) => [key, String(value)]),
      ),
    }));
    await this.handleImport({ ...job, payload: { ...job.payload, mode: 'create', records } });
  }

  private async fail(operation: OperationRow, error: unknown, label: string): Promise<void> {
    const message = (error as Error).message;
    await this.operations.markFailed(operation.id, message);
    this.logger.error(`${label} ${operation.id} falló: ${message}`);
    await this.notify(operation, 'operation.failed', `${label} fallida`, message.slice(0, 500));
  }

  private async notify(operation: OperationRow, type: string, title: string, body: string): Promise<void> {
    try {
      await this.notifications.notify({
        companyId: operation.company_id,
        userId: operation.user_id,
        type,
        category: 'operations',
        title,
        body,
        link: '/operations',
        data: { operationId: operation.id, kind: operation.kind, resource: operation.resource },
      });
    } catch (error) {
      this.logger.warn(`No se pudo crear la notificación de la operación: ${(error as Error).message}`);
    }
  }
}
