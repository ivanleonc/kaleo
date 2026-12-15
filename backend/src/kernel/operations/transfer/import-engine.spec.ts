import { describe, expect, it } from 'vitest';
import { matrixToRecords, planRecords, mapHeaders } from './import-engine.js';
import { parseNumber, parseCell } from './transfer-values.js';
import { RowError, type DataSpec, type TransferField } from './transfer.types.js';

const FIELDS: TransferField[] = [
  { key: 'code', header: 'Código', aliases: ['codigo'], type: 'text' },
  { key: 'name', header: 'Nombre', type: 'text', required: true, maxLength: 10 },
  { key: 'active', header: 'Activa', type: 'boolean' },
  { key: 'price', header: 'Precio', type: 'number', min: 0 },
  {
    key: 'kind',
    header: 'Tipo',
    type: 'enum',
    options: [
      { value: 'product', label: 'Producto' },
      { value: 'service', label: 'Servicio' },
    ],
  },
  { key: 'members', header: 'Personas', type: 'number', readOnly: true },
];

const EXISTING = new Map([['a1', 'id-a1']]);

const spec: DataSpec<null> = {
  readPermission: 'r',
  createPermission: 'c',
  updatePermission: 'u',
  keyHint: 'por código',
  fields: FIELDS,
  loadContext: async () => null,
  exportRows: async () => [],
  plan: (row) => {
    if (row.name === 'Prohibido') throw new RowError('Nombre no permitido');
    const key = (row.code as string) ?? (row.name as string);
    return { key, existingId: EXISTING.get(key.toLowerCase()) ?? null, payload: row };
  },
  apply: async () => {},
};
const scope = { companyId: 'c-1', actorId: 'u-1' };

describe('mapHeaders', () => {
  it('reconoce encabezados por nombre, alias, tildes y asterisco; avisa los desconocidos', () => {
    const { mapping } = mapHeaders(['CODIGO', 'Nombre *', 'Color', 'Personas'], FIELDS);
    expect(mapping.matched.map((m) => m.field)).toEqual(['code', 'name']);
    expect(mapping.unknown).toEqual(['Color']); // "Personas" es de solo lectura: no es error
    expect(mapping.missingRequired).toEqual([]);
  });

  it('reporta las columnas obligatorias que faltan', () => {
    expect(mapHeaders(['Código'], FIELDS).mapping.missingRequired).toEqual(['Nombre']);
  });
});

describe('matrixToRecords', () => {
  it('conserva el número de fila de Excel e ignora filas vacías', () => {
    const { records } = matrixToRecords(
      [['Código', 'Nombre'], ['A1', 'Norte'], [], ['', ''], ['B2', 'Sur']],
      FIELDS,
    );
    expect(records.map((r) => r.row)).toEqual([2, 5]);
  });

  it('rechaza archivos que superan el máximo', () => {
    const matrix = [['Nombre'], ['a'], ['b'], ['c']];
    expect(() => matrixToRecords(matrix, FIELDS, 2)).toThrow('el máximo es 2');
  });

  it('rechaza archivos sin columnas reconocibles', () => {
    expect(() => matrixToRecords([['x', 'y'], ['1', '2']], FIELDS)).toThrow('No reconocimos');
  });
});

describe('valores', () => {
  it('entiende números latinos y anglosajones', () => {
    expect(parseNumber('1.234,56')).toBe(1234.56);
    expect(parseNumber('1,234.56')).toBe(1234.56);
    expect(parseNumber('34.900')).toBe(34900);
    expect(parseNumber('12,5')).toBe(12.5);
    expect(parseNumber('$ 2.500.000')).toBe(2500000);
    expect(parseNumber('abc')).toBeNull();
  });

  it('valida Sí/No, opciones por etiqueta y longitud', () => {
    expect(parseCell(FIELDS[2]!, 'sí')).toBe(true);
    expect(parseCell(FIELDS[4]!, 'servicio')).toBe('service');
    expect(() => parseCell(FIELDS[4]!, 'otro')).toThrow('Usa: Producto, Servicio');
    expect(() => parseCell(FIELDS[1]!, 'Nombre demasiado largo')).toThrow('máximo 10');
  });
});

describe('planRecords', () => {
  const records = (rows: Array<Record<string, string>>) =>
    rows.map((values, index) => ({ row: index + 2, values }));

  it('decide crear, actualizar u omitir según el modo', async () => {
    const input = records([{ code: 'A1', name: 'Norte' }, { code: 'B2', name: 'Sur' }]);

    const create = await planRecords(spec, input, 'create', null, scope);
    expect(create.map((p) => p.result.action)).toEqual(['skip', 'create']);
    expect(create[0]!.result.message).toContain('Ya existe');

    const upsert = await planRecords(spec, input, 'upsert', null, scope);
    expect(upsert.map((p) => p.result.action)).toEqual(['update', 'create']);

    const update = await planRecords(spec, input, 'update', null, scope);
    expect(update.map((p) => p.result.action)).toEqual(['update', 'skip']);
  });

  it('marca errores de formato, de dominio, repetidos y obligatorios para crear', async () => {
    const planned = await planRecords(
      spec,
      records([
        { code: 'C3', name: 'Uno', price: '-5' },
        { name: 'Prohibido' },
        { code: 'D4', name: 'Dos' },
        { code: 'd4', name: 'Tres' },
        { code: 'E5' },
        { code: 'A1' },
      ]),
      'upsert',
      null,
      scope,
    );
    const results = planned.map((p) => p.result);
    expect(results[0]).toMatchObject({ action: 'error', message: expect.stringContaining('mayor o igual a 0') });
    expect(results[1]).toMatchObject({ action: 'error', message: 'Nombre no permitido' });
    expect(results[2]!.action).toBe('create');
    expect(results[3]).toMatchObject({ action: 'error', message: expect.stringContaining('fila 4') });
    expect(results[4]).toMatchObject({ action: 'error', message: 'Para crear falta: Nombre' });
    // Actualizar no exige los obligatorios: la celda vacía conserva el valor.
    expect(results[5]!.action).toBe('update');
  });
});
