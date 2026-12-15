import { Injectable, NotFoundException } from '@nestjs/common';
import { OperationsRepository } from './operations.repository.js';
import type { OperationRow } from './operations.types.js';

/** Colas anteriores al centro de importación/exportación (compatibilidad). */
export const EXPORT_JOB_QUEUE = 'export.generate';
export const REPORT_JOB_QUEUE = 'report.generate';
export const BRANCH_IMPORT_JOB_QUEUE = 'import.branches';

/** Estado y archivos de las operaciones. Crear/encolar vive en TransferService. */
@Injectable()
export class OperationsService {
  constructor(private readonly repository: OperationsRepository) {}

  async get(companyId: string, userId: string, id: string): Promise<OperationRow> {
    const operation = await this.repository.get(companyId, userId, id);
    if (!operation) throw new NotFoundException('Operación no encontrada');
    return operation;
  }

  list(companyId: string, userId: string, limit?: number): Promise<OperationRow[]> {
    return this.repository.list(companyId, userId, limit);
  }

  async remove(companyId: string, userId: string, id: string): Promise<void> {
    const removed = await this.repository.remove(companyId, userId, id);
    if (!removed) throw new NotFoundException('Operación no encontrada o todavía en curso');
  }

  async getForWorker(id: string): Promise<OperationRow> {
    const operation = await this.repository.getInternal(id);
    if (!operation) throw new NotFoundException('Operación no encontrada');
    return operation;
  }

  markProcessing(id: string) {
    return this.repository.markProcessing(id);
  }

  markReady(
    id: string,
    result: {
      filename?: string | null;
      contentType?: string | null;
      data?: Buffer | null;
      summary?: Record<string, unknown>;
    },
  ) {
    return this.repository.markReady(id, result);
  }

  markFailed(id: string, error: string) {
    return this.repository.markFailed(id, error);
  }
}
