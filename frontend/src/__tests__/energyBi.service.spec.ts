import { describe, expect, it } from 'vitest';
import {
  countActiveFilters,
  emptyEnergyBiFilters,
  serializeQueryParams,
  splitList,
  toQueryParams,
} from '@/services/energy-bi.service';

describe('energy-bi.service', () => {
  it('omite filtros vacíos y conserva los multivalor sin duplicados', () => {
    const filters = {
      ...emptyEnergyBiFilters(),
      periodFrom: '202501',
      zona: ['ZN-NORTE', 'ZN-SUR', 'ZN-NORTE'],
      estratoNum: ['1', '2'],
      categoria: [],
    };

    expect(toQueryParams(filters, { grupo_novedad: ['DESOCUPADO'], limit: 20, nivel_riesgo: [] })).toEqual({
      period_from: '202501',
      zona: ['ZN-NORTE', 'ZN-SUR'],
      estrato_num: ['1', '2'],
      grupo_novedad: ['DESOCUPADO'],
      limit: 20,
    });
    expect(countActiveFilters(filters)).toBe(3);
  });

  it('serializa los arreglos como parámetros repetidos para Django', () => {
    expect(
      serializeQueryParams({ zona: ['ZN-NORTE', 'ZN-SUR'], plan_comercial: ['PLAN SMARTGRID'], limit: 20 }),
    ).toBe('zona=ZN-NORTE&zona=ZN-SUR&plan_comercial=PLAN+SMARTGRID&limit=20');
  });

  it('separa listas escritas a mano', () => {
    expect(splitList(' 16111, 41102 ;T1720 ')).toEqual(['16111', '41102', 'T1720']);
    expect(splitList('  ')).toEqual([]);
  });
});
