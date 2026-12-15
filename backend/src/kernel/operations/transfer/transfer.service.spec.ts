import { describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { TransferService } from './transfer.service.js';
import { RowError, type TransferDefinition } from './transfer.types.js';

const OWNER = { companyRoles: { 'c-1': ['Owner'] } };
const VIEWER = { companyRoles: { 'c-1': ['Viewer'] }, companyPermissions: { 'c-1': ['core.branches.read'] } };
const CREATOR = {
  companyRoles: { 'c-1': ['Editor'] },
  companyPermissions: { 'c-1': ['core.branches.read', 'core.branches.create'] },
};
const scope = { companyId: 'c-1', actorId: 'u-1' };

function branchesDefinition(applied: string[] = []): TransferDefinition {
  return {
    key: 'branches',
    label: 'Sedes',
    description: '',
    group: 'Empresa',
    sheetName: 'Sedes',
    fileBase: 'sedes',
    report: {
      permission: 'core.branches.read',
      columns: [{ id: 'name', header: 'Nombre' }],
      generate: vi.fn(async () => ({ buffer: Buffer.from(''), filename: 'r.csv', contentType: 'text/csv' })),
    },
    data: {
      readPermission: 'core.branches.read',
      createPermission: 'core.branches.create',
      updatePermission: 'core.branches.update',
      keyHint: 'por el nombre',
      importNotice: 'Aviso',
      fields: [
        { key: 'name', header: 'Nombre', type: 'text', required: true },
        { key: 'active', header: 'Activa', type: 'boolean' },
      ],
      loadContext: async () => ({ existing: new Set(['norte']) }),
      exportRows: async () => [{ name: 'Norte', active: true }],
      referenceLists: () => [{ title: 'Ciudades', values: ['Bogotá'] }],
      plan: (row, ctx: any) => {
        const name = row.name as string;
        if (name === 'Mala') throw new RowError('No permitida');
        return { key: name, existingId: ctx.existing.has(name.toLowerCase()) ? 'b-1' : null, payload: row };
      },
      apply: async (_action, plan) => {
        if (plan.key === 'Falla') throw new Error('Conflicto al guardar');
        applied.push(plan.key);
      },
    },
  };
}

const packDefinition: TransferDefinition = {
  key: 'parties',
  label: 'Terceros',
  description: '',
  group: 'Comercial',
  moduleCode: 'shared.parties',
  sheetName: 'Terceros',
  fileBase: 'terceros',
  report: { permission: 'core.parties.read', columns: [], generate: vi.fn() },
};

function createService(definitions: TransferDefinition[], modules: string[] = []) {
  const repository = {
    create: vi.fn(async (_c: string, _u: string, kind: string, resource: string, format: string, params: unknown) => ({
      id: 'op-1',
      company_id: 'c-1',
      user_id: 'u-1',
      kind,
      resource,
      format,
      params,
    })),
    updateProgress: vi.fn(async () => {}),
    markReady: vi.fn(async () => {}),
    markFailed: vi.fn(async () => {}),
    get: vi.fn(),
  } as any;
  const jobs = { enqueue: vi.fn(async () => 'job-1') } as any;
  const entitlements = { isModuleIncluded: vi.fn(async (_c: string, code: string) => modules.includes(code)) } as any;
  const companies = { findById: vi.fn(async () => ({ name: 'Acme' })) } as any;
  const audit = { log: vi.fn(async () => {}) } as any;
  const service = new TransferService(definitions, repository, jobs, entitlements, companies, audit);
  return { service, repository, jobs, audit };
}

const csv = (text: string) => ({ buffer: Buffer.from(text, 'utf-8'), originalname: 'sedes.csv' });

describe('TransferService.catalog', () => {
  it('muestra solo recursos con módulo activo y permisos, con los modos permitidos', async () => {
    const { service } = createService([branchesDefinition(), packDefinition]);

    const viewer = await service.catalog(VIEWER, 'c-1');
    expect(viewer.resources.map((r) => r.key)).toEqual(['branches']);
    expect(viewer.resources[0]!.data).toMatchObject({ canExport: true, modes: [] });

    const creator = await service.catalog(CREATOR, 'c-1');
    expect(creator.resources[0]!.data!.modes).toEqual(['create']);

    const owner = await service.catalog(OWNER, 'c-1');
    expect(owner.resources[0]!.data!.modes).toEqual(['create', 'upsert', 'update']);
    expect(owner.workbook).toBe(true);
  });

  it('incluye recursos de packs cuando la empresa tiene el módulo', async () => {
    const { service } = createService([branchesDefinition(), packDefinition], ['shared.parties']);
    const result = await service.catalog(OWNER, 'c-1');
    expect(result.resources.map((r) => r.key)).toEqual(['branches', 'parties']);
  });
});

describe('TransferService import', () => {
  it('la vista previa no escribe y ordena los errores primero', async () => {
    const applied: string[] = [];
    const { service, jobs } = createService([branchesDefinition(applied)]);

    const preview = await service.preview(OWNER, scope, 'branches', csv('Nombre;Activa;Extra\nNorte;sí;x\nSur;no;\nMala;;\n'), 'upsert');

    expect(preview.counts).toEqual({ create: 1, update: 1, skip: 0, error: 1 });
    expect(preview.rows[0]).toMatchObject({ row: 4, action: 'error', message: 'No permitida' });
    expect(preview.headers.unknown).toEqual(['Extra']);
    expect(applied).toEqual([]);
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('rechaza un modo que el usuario no puede usar', async () => {
    const { service } = createService([branchesDefinition()]);
    await expect(service.preview(CREATOR, scope, 'branches', csv('Nombre\nNorte'), 'upsert')).rejects.toThrow(
      'No tienes permiso',
    );
  });

  it('encola la importación sin reintentos con las filas del archivo', async () => {
    const { service, jobs, repository } = createService([branchesDefinition()]);
    await service.requestImport(CREATOR, scope, 'branches', csv('Nombre\nSur\n'), 'create');

    expect(repository.create).toHaveBeenCalledWith('c-1', 'u-1', 'import', 'branches', 'csv', {
      mode: 'create',
      fileName: 'sedes.csv',
      rows: 1,
    });
    expect(jobs.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: 'transfer.import',
        maxAttempts: 1,
        payload: expect.objectContaining({ records: [{ row: 2, values: { name: 'Sur' } }], operationId: 'op-1' }),
      }),
    );
  });

  it('aplica fila por fila, guarda el reporte de revisión y audita', async () => {
    const applied: string[] = [];
    const { service, repository, audit } = createService([branchesDefinition(applied)]);
    const records = ['Sur', 'Falla', 'Mala', 'Norte'].map((name, i) => ({ row: i + 2, values: { name } }));

    const message = await service.runImport(
      { id: 'op-1', resource: 'branches', params: { fileName: 'x.csv' } } as any,
      { mode: 'create', records },
      scope,
    );

    expect(applied).toEqual(['Sur']);
    const [, ready] = repository.markReady.mock.calls[0];
    expect(ready.summary.counts).toEqual({ create: 1, update: 0, skip: 1, error: 2 });
    expect(ready.summary.rows.map((r: any) => r.row)).toEqual([3, 4, 5]);
    expect(ready.filename).toMatch(/^revisar-sedes-.*\.xlsx$/);
    expect(message).toContain('1 creados');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'DATA_IMPORTED' }));

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(ready.data);
    const sheet = workbook.worksheets[0]!;
    expect(sheet.getRow(1).values).toEqual(expect.arrayContaining(['Nombre *', 'Fila original', 'Motivo']));
    expect(sheet.rowCount).toBe(4);
  });
});

describe('TransferService export', () => {
  it('la plantilla trae la hoja de datos primero, instrucciones y valores', async () => {
    const { service } = createService([branchesDefinition()]);
    const file = await service.template(OWNER, scope, 'branches', 'xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.buffer as any);

    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Sedes', 'Instrucciones', 'Valores']);
    expect(workbook.worksheets[0]!.getCell('A1').value).toBe('Nombre *');
    expect(workbook.worksheets[0]!.getCell('B2').dataValidation).toMatchObject({ type: 'list' });
  });

  it('exige permiso del reporte y guarda los parámetros para repetir', async () => {
    const { service, repository } = createService([branchesDefinition()]);
    await expect(
      service.requestExport({ companyRoles: { 'c-1': [] } }, scope, 'branches', { layout: 'report', format: 'csv' }),
    ).rejects.toThrow('No tienes permiso');

    await service.requestExport(VIEWER, scope, 'branches', {
      layout: 'report',
      format: 'xlsx',
      filters: { status: 'active', search: '' },
    });
    expect(repository.create.mock.calls[0][5]).toEqual({
      layout: 'report',
      format: 'xlsx',
      filters: { status: 'active' },
    });
  });

  it('la copia completa incluye una hoja por recurso y un resumen', async () => {
    const { service } = createService([branchesDefinition()]);
    const file = await service.runExport(
      { id: 'op-1', resource: 'workbook', format: 'xlsx' } as any,
      { resources: ['branches'] },
      scope,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.buffer as any);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Sedes', 'Resumen']);
    expect(workbook.worksheets[0]!.getCell('A2').value).toBe('Norte');
    expect(workbook.worksheets[0]!.getCell('B2').value).toBe('Sí');
  });
});
