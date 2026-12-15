import { describe, expect, it, vi } from 'vitest';
import { OperationsJobHandler } from './operations-job.handler.js';
import type { JobRow } from '../jobs/jobs.types.js';

const OPERATION = {
  id: 'op-1',
  company_id: 'company-1',
  user_id: 'user-1',
  kind: 'export',
  resource: 'members',
  format: 'csv',
  status: 'pending',
  filename: null,
  content_type: null,
  data: null,
  result: null,
  error: null,
  created_at: new Date().toISOString(),
  completed_at: null,
};

function job(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: 'job-1',
    company_id: 'company-1',
    queue: 'transfer.export',
    payload: { operationId: 'op-1' },
    status: 'running',
    run_at: new Date().toISOString(),
    attempts: 1,
    max_attempts: 5,
    locked_at: null,
    locked_by: null,
    last_error: null,
    completed_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function createHandler(operationOverrides: Record<string, unknown> = {}) {
  const handlers = new Map<string, (job: JobRow) => Promise<void>>();
  const timeouts = new Map<string, number | undefined>();
  const operations = {
    getForWorker: vi.fn(async () => ({ ...OPERATION, ...operationOverrides })),
    markProcessing: vi.fn(async () => {}),
    markReady: vi.fn(async () => {}),
    markFailed: vi.fn(async () => {}),
  } as any;
  const transfer = {
    runExport: vi.fn(async () => ({ buffer: Buffer.from('a,b'), filename: 'x.csv', contentType: 'text/csv' })),
    runImport: vi.fn(async () => 'Importación de sedes: 2 creados'),
  } as any;
  const notifications = { notify: vi.fn(async () => ({ id: 'n-1' })) } as any;

  const handler = new OperationsJobHandler(
    {
      registerHandler: (queue: string, fn: any, options?: { timeoutMs?: number }) => {
        handlers.set(queue, fn);
        timeouts.set(queue, options?.timeoutMs);
      },
    } as any,
    operations,
    transfer,
    notifications,
  );
  handler.onModuleInit();
  return { handlers, timeouts, operations, transfer, notifications };
}

describe('OperationsJobHandler', () => {
  it('genera el archivo, marca la operación lista y avisa', async () => {
    const { handlers, operations, transfer, notifications } = createHandler();
    await handlers.get('transfer.export')!(job({ payload: { operationId: 'op-1', layout: 'data' } }));

    expect(transfer.runExport).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'op-1' }),
      expect.objectContaining({ layout: 'data' }),
      { companyId: 'company-1', actorId: 'user-1' },
    );
    expect(operations.markReady).toHaveBeenCalledWith('op-1', expect.objectContaining({ filename: 'x.csv' }));
    expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'operation.completed' }));
  });

  it('marca failed y avisa si la exportación lanza', async () => {
    const { handlers, operations, transfer, notifications } = createHandler();
    transfer.runExport.mockRejectedValueOnce(new Error('boom'));

    await expect(handlers.get('transfer.export')!(job())).rejects.toThrow('boom');
    expect(operations.markFailed).toHaveBeenCalledWith('op-1', 'boom');
    expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'operation.failed' }));
  });

  it('no falla la operación si la notificación falla', async () => {
    const { handlers, operations, notifications } = createHandler();
    notifications.notify.mockRejectedValueOnce(new Error('sin notificaciones'));
    await handlers.get('transfer.export')!(job());
    expect(operations.markFailed).not.toHaveBeenCalled();
  });

  it('importa con un tiempo límite amplio y avisa el resumen', async () => {
    const { handlers, timeouts, transfer, notifications } = createHandler({ kind: 'import', resource: 'branches' });
    await handlers.get('transfer.import')!(job({ queue: 'transfer.import' }));

    expect(timeouts.get('transfer.import')).toBeGreaterThan(60_000);
    expect(transfer.runImport).toHaveBeenCalled();
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Importación de sedes: 2 creados' }),
    );
  });

  it('procesa jobs de la cola anterior de sedes con el motor nuevo', async () => {
    const { handlers, transfer } = createHandler({ kind: 'import', resource: 'branches' });
    await handlers.get('import.branches')!(
      job({ queue: 'import.branches', payload: { operationId: 'op-1', rows: [{ name: 'Norte', city: 'Cali' }] } }),
    );
    const payload = transfer.runImport.mock.calls[0][1];
    expect(payload.mode).toBe('create');
    expect(payload.records).toEqual([{ row: 2, values: { name: 'Norte', city: 'Cali' } }]);
  });
});
