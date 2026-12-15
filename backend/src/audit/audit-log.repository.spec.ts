import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuditLogRepository } from './audit-log.repository.js';
import { encodeAuditCursor } from './audit-cursor.js';

vi.mock('../common/tenancy/tenant-transaction.js', () => ({
  withTenantTransaction: async (dataSource: any, _context: any, fn: any) =>
    fn({ query: dataSource.query }),
}));

function createContext(companyId = 'company-1') {
  return {
    requireCompanyId: () => companyId,
    getUserId: () => 'user-1',
    get: () => ({ requestId: 'req-1', userId: 'user-1', isSuperAdmin: false }),
    setCompany: vi.fn(),
    setUser: vi.fn(),
  } as any;
}

/**
 * Valida el SQL de la paginación por cursor con un DataSource falso que captura
 * las consultas. Es donde más fácil se cuela una numeración de placeholders
 * equivocada, y `audit_logs` está particionada: un índice mal correlacionado
 * rompe la consulta en cuanto hay más de una partición con datos.
 */
function createDataSourceStub(rows: any[] = []) {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const dataSource = {
    query: vi.fn(async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return rows;
    }),
  };
  return { dataSource, calls };
}

function placeholders(sql: string): number[] {
  return [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
}

const LAST_ROW = {
  id: 'ffffffff-0000-4000-8000-000000000000',
  created_at: new Date('2026-06-01T08:15:45.123Z'),
};

describe('AuditLogRepository.logInTransaction', () => {
  it('inserta con el QueryRunner y los metadatos nuevos', async () => {
    const calls: Array<{ sql: string; params: any[] }> = [];
    const runner = {
      query: vi.fn(async (sql: string, params: any[] = []) => {
        calls.push({ sql, params });
        return [];
      }),
    };
    const repository = new AuditLogRepository({} as any, {} as any);

    await repository.logInTransaction(runner as any, {
      companyId: 'company-1',
      userId: 'user-1',
      action: 'POST /api/companies',
      entityType: 'Company',
      entityId: 'company-1',
      moduleCode: 'core.tenancy',
      source: 'api',
      requestId: 'req-1',
      actorType: 'user',
      actorId: 'user-1',
    });

    expect(calls[0]!.sql).toContain('module_code');
    expect(calls[0]!.sql).toContain('request_id');
    expect(calls[0]!.params[12]).toBe('core.tenancy');
    expect(calls[0]!.params[13]).toBe('api');
    expect(calls[0]!.params[14]).toBe('req-1');
    expect(calls[0]!.params[16]).toBe('user');
    expect(calls[0]!.params[17]).toBe('user-1');
  });
});

describe('AuditLogRepository.findFiltered', () => {
  let calls: Array<{ sql: string; params: any[] }>;
  let repository: AuditLogRepository;

  beforeEach(() => {
    const stub = createDataSourceStub();
    calls = stub.calls;
    repository = new AuditLogRepository(stub.dataSource as any, createContext());
  });

  it('ordena por created_at e id para desempatar', async () => {
    await repository.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(calls[0].sql).toContain('ORDER BY al.created_at DESC, al.id DESC');
  });

  it('pide una fila extra para detectar página siguiente sin COUNT', async () => {
    await repository.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(calls[0].sql).not.toMatch(/COUNT\s*\(/i);
    expect(calls[0].sql).toContain('LIMIT $3');
    expect(calls[0].params[2]).toBe(21);
  });

  it('usa la comparación por tuplas al recibir un cursor', async () => {
    const cursor = encodeAuditCursor({ created_at: '2026-06-01T08:15:45.123Z', id: LAST_ROW.id });
    await repository.findFiltered({ companyId: 'company-1', limit: 20, cursor });

    const { sql, params } = calls[0];
    expect(sql).toContain('(al.created_at, al.id) < ($3, $4)');
    expect(params[2]).toBe('2026-06-01T08:15:45.123Z');
    expect(params[3]).toBe(LAST_ROW.id);
    expect(sql).toContain('LIMIT $5');
    expect(params[4]).toBe(21);
  });

  it('omite la condición de cursor cuando no se envía', async () => {
    await repository.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(calls[0].sql).not.toContain('al.id) <');
  });

  it('numera los placeholders sin huecos ni repeticiones', async () => {
    const cursor = encodeAuditCursor({ created_at: '2026-06-01T08:15:45.123Z', id: LAST_ROW.id });
    await repository.findFiltered({
      companyId: 'company-1',
      limit: 20,
      cursor,
      entityType: 'User',
      action: 'CREATE',
      userId: 'user-1',
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.000Z',
    });

    const numbers = placeholders(calls[0].sql);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(calls[0].params).toHaveLength(9);
  });

  it('marca hasNext y devuelve cursor cuando sobra la fila extra', async () => {
    const stub = createDataSourceStub([
      { id: 'a1', created_at: new Date('2026-06-02T00:00:00.000Z') },
      { id: 'b2', created_at: new Date('2026-06-01T00:00:00.000Z') },
    ]);
    const repo = new AuditLogRepository(stub.dataSource as any, createContext());

    const result = await repo.findFiltered({ companyId: 'company-1', limit: 1 });

    expect(result.hasNext).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe('a1');
    // El cursor apunta a la última fila ENTREGADA, no a la fila sobrante: la
    // siguiente página debe empezar justo después de lo que el cliente vio.
    expect(result.nextCursor).toBe(
      encodeAuditCursor({ created_at: '2026-06-02T00:00:00.000Z', id: 'a1' }),
    );
  });

  it('no devuelve cursor en la última página', async () => {
    const stub = createDataSourceStub([{ id: 'a1', created_at: new Date('2026-06-01T00:00:00.000Z') }]);
    const repo = new AuditLogRepository(stub.dataSource as any, createContext());

    const result = await repo.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(result.hasNext).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it('devuelve página vacía sin cursor cuando no hay filas', async () => {
    const result = await repository.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.hasNext).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it('aplica la ventana de 30 días por defecto', async () => {
    await repository.findFiltered({ companyId: 'company-1', limit: 20 });

    expect(calls[0].sql).toContain('al.created_at >= $2');
    const from = new Date(calls[0].params[1]);
    const diffDays = (Date.now() - from.getTime()) / 86_400_000;
    expect(diffDays).toBeGreaterThan(29);
    expect(diffDays).toBeLessThan(31);
  });
});

describe('AuditLogRepository: filtros legibles', () => {
  it('"changes" oculta consultas y renovaciones pero conserva exportaciones', async () => {
    const stub = createDataSourceStub();
    const repo = new AuditLogRepository(stub.dataSource as any, createContext());
    await repo.findFiltered({ companyId: 'company-1', limit: 20, kind: 'changes' });

    const { sql } = stub.calls[0];
    expect(sql).toContain("al.action NOT ILIKE 'GET %'");
    expect(sql).toContain("al.action ILIKE '%/export%'");
    expect(sql).toContain("al.action <> 'TOKEN_REFRESHED'");
  });

  it('filtra por categoría, búsqueda e intentos fallidos con placeholders consecutivos', async () => {
    const stub = createDataSourceStub();
    const repo = new AuditLogRepository(stub.dataSource as any, createContext());
    await repo.findFiltered({
      companyId: 'company-1',
      limit: 20,
      userId: 'user-1',
      category: 'roles',
      search: 'ana',
      failed: true,
    });

    const { sql, params } = stub.calls[0];
    expect([...new Set(placeholders(sql))]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(params).toEqual(['company-1', 'user-1', expect.any(String), 'roles', '%ana%', 21]);
    expect(sql).toContain("u.name ILIKE $5 OR u.email ILIKE $5");
    expect(sql).toContain('al.response_status >= 400');
    expect(sql).toContain('AS category');
  });

  it('el resumen cuenta solo cambios de los últimos días', async () => {
    const stub = createDataSourceStub([{ changes: 12, people: 3, failed: 1 }]);
    const repo = new AuditLogRepository(stub.dataSource as any, createContext());
    await expect(repo.getSummary('company-1', 7)).resolves.toEqual({ days: 7, changes: 12, people: 3, failed: 1 });
    expect(stub.calls[0].sql).toContain("al.action NOT ILIKE 'GET %'");
  });
});
