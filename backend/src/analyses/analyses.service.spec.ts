import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalysesService } from './analyses.service.js';
import { TabularExportService } from '../common/export/tabular-export.service.js';
import { createEnergyResult } from './testing/energy-result.fixture.js';

function createRepositoryStub() {
  return {
    findPagedByCompany: vi.fn(),
    findForExport: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    rename: vi.fn(),
    softDelete: vi.fn(),
  };
}

function createExportServiceStub() {
  return {
    resolveColumns: vi.fn((columns) => columns),
    generate: vi.fn(async () => ({
      buffer: Buffer.from(''),
      filename: 'x.csv',
      contentType: 'text/csv',
    })),
  };
}

function createEntitlementsStub() {
  return {
    assertModule: vi.fn(async () => {}),
    assertWithinLimit: vi.fn(async () => {}),
    consume: vi.fn(async () => 1),
  };
}

function analysisRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'analysis-1',
    company_id: 'company-1',
    created_by: 'user-1',
    created_by_name: 'Ana',
    name: 'Enero',
    analysis_type: 'energy',
    source: 'api',
    file_name: 'enero.xlsx',
    file_size: 120,
    summary: { periodFrom: '2026-01-01' },
    result: createEnergyResult(),
    created_at: '2026-02-01T00:00:00.000Z',
    updated_at: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('AnalysesService', () => {
  let repository: ReturnType<typeof createRepositoryStub>;
  let entitlements: ReturnType<typeof createEntitlementsStub>;
  let service: AnalysesService;

  beforeEach(() => {
    repository = createRepositoryStub();
    entitlements = createEntitlementsStub();
    service = new AnalysesService(repository as any, createExportServiceStub() as any, entitlements as any);
  });

  it('lista análisis sin incluir el resultado completo', async () => {
    repository.findPagedByCompany.mockResolvedValue({
      data: [analysisRow()],
      total: 1,
      page: 1,
      limit: 20,
    });

    const result = await service.getAnalyses('company-1');

    expect(result.data[0]).not.toHaveProperty('result');
    expect(result.data[0].summary).toEqual({ periodFrom: '2026-01-01' });
  });

  it('crea un análisis de energía derivando source y summary', async () => {
    repository.create.mockImplementation(async (_companyId, _userId, data) => analysisRow({
      source: data.source,
      summary: data.summary,
    }));

    const result = await service.createAnalysis('company-1', 'user-1', {
      name: 'Enero',
      analysis_type: 'energy',
      file_name: 'enero.xlsx',
      file_size: 120,
      result: createEnergyResult(),
    });

    expect(repository.create).toHaveBeenCalledWith(
      'company-1',
      'user-1',
      expect.objectContaining({
        source: 'api',
        summary: expect.objectContaining({
          periodFrom: '2026-01-01',
          periodTo: '2026-01-31',
          rowsProcessed: 120,
        }),
      }),
    );
    expect(result).not.toHaveProperty('result');
    expect(entitlements.consume).toHaveBeenCalledWith(
      'company-1',
      'energy.analytics',
      'create',
      1,
    );
  });

  it('bloquea la creación cuando se supera el límite del plan', async () => {
    entitlements.assertWithinLimit.mockRejectedValue(new Error('LIMIT_EXCEEDED'));

    await expect(service.createAnalysis('company-1', 'user-1', {
      name: 'Enero',
      analysis_type: 'energy',
      file_name: 'enero.xlsx',
      file_size: 120,
      result: createEnergyResult(),
    })).rejects.toThrow('LIMIT_EXCEEDED');

    expect(repository.create).not.toHaveBeenCalled();
  });

  it('exige metadatos del archivo para energía', async () => {
    await expect(service.createAnalysis('company-1', 'user-1', {
      name: 'Enero',
      analysis_type: 'energy',
      file_size: 120,
      result: createEnergyResult(),
    } as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza resultados de energía inválidos', async () => {
    await expect(service.createAnalysis('company-1', 'user-1', {
      name: 'Enero',
      analysis_type: 'energy',
      file_name: 'enero.xlsx',
      file_size: 120,
      result: { meta: {} },
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza tipos no soportados', async () => {
    await expect(service.createAnalysis('company-1', 'user-1', {
      name: 'Otro',
      analysis_type: 'other',
      file_name: 'otro.xlsx',
      file_size: 120,
      result: {},
    } as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('devuelve 404 si el análisis no existe', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.getAnalysisById('company-1', 'analysis-1'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('renombra y falla con 404 si no existe', async () => {
    repository.rename.mockResolvedValue(null);

    await expect(service.renameAnalysis('company-1', 'analysis-1', 'Nuevo'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('elimina y falla con 404 si no existe', async () => {
    repository.softDelete.mockResolvedValue(false);

    await expect(service.deleteAnalysis('company-1', 'analysis-1'))
      .rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AnalysesService.exportAnalyses', () => {
  let repository: ReturnType<typeof createRepositoryStub>;
  let service: AnalysesService;

  beforeEach(() => {
    repository = createRepositoryStub();
    service = new AnalysesService(
      repository as any,
      new TabularExportService() as any,
      createEntitlementsStub() as any,
    );
  });

  it('exporta solo las columnas solicitadas en CSV', async () => {
    repository.findForExport.mockResolvedValue([analysisRow()]);

    const file = await service.exportAnalyses(
      'company-1',
      {},
      { sortBy: 'name', sortDir: 'asc' },
      'csv',
      ['name', 'analysis_type'],
    );

    const text = file.buffer.toString('utf-8');
    expect(text).toContain('"Análisis","Tipo"');
    expect(text).not.toContain('"Resumen"');
    expect(file.filename.endsWith('.csv')).toBe(true);
  });

  it('rechaza ids de columna que no existen', async () => {
    repository.findForExport.mockResolvedValue([analysisRow()]);

    await expect(
      service.exportAnalyses('company-1', {}, {}, 'csv', ['columna_fantasma']),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AnalysesService.exportCriticalZones', () => {
  let repository: ReturnType<typeof createRepositoryStub>;
  let service: AnalysesService;

  beforeEach(() => {
    repository = createRepositoryStub();
    service = new AnalysesService(
      repository as any,
      new TabularExportService() as any,
      createEntitlementsStub() as any,
    );
  });

  it('exporta las zonas críticas del análisis', async () => {
    repository.findById.mockResolvedValue(analysisRow());

    const file = await service.exportCriticalZones('company-1', 'analysis-1', 'csv');

    const text = file.buffer.toString('utf-8');
    expect(text).toContain('"Zona"');
    expect(text).toContain('"% Pérdida"');
  });

  it('falla si el análisis no es de energía', async () => {
    repository.findById.mockResolvedValue(analysisRow({ analysis_type: 'other' }));

    await expect(
      service.exportCriticalZones('company-1', 'analysis-1', 'csv'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
