import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import OperationsView from '@/views/OperationsView.vue';
import type { Operation, TransferCatalog } from '@/types/operation';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  catalog: vi.fn(),
  previewImport: vi.fn(),
  startImport: vi.fn(),
  requestExport: vi.fn(),
  requestWorkbook: vi.fn(),
  downloadTemplate: vi.fn(),
  download: vi.fn(),
  retry: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  query: {} as Record<string, string>,
}));

vi.mock('@/services/operations.service', () => ({
  operationsService: {
    list: mocks.list,
    catalog: mocks.catalog,
    previewImport: mocks.previewImport,
    startImport: mocks.startImport,
    requestExport: mocks.requestExport,
    requestWorkbook: mocks.requestWorkbook,
    downloadTemplate: mocks.downloadTemplate,
    download: mocks.download,
    retry: mocks.retry,
    remove: mocks.remove,
  },
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query, params: { companyId: 'c-1' }, path: '/companies/c-1/operations' }),
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
}));

vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const CATALOG: TransferCatalog = {
  workbook: true,
  resources: [
    {
      key: 'branches',
      label: 'Sedes',
      description: 'Ubicaciones',
      group: 'Empresa',
      report: {
        columns: [
          { id: 'name', header: 'Nombre' },
          { id: 'status', header: 'Estado' },
        ],
        filters: [{ key: 'status', label: 'Estado', type: 'select', options: [{ value: 'active', label: 'Activa' }] }],
      },
      data: {
        canExport: true,
        modes: ['create', 'upsert', 'update'],
        keyHint: 'por el Código',
        maxRows: 1000,
        importNotice: null,
        fields: [
          { key: 'code', header: 'Código', type: 'text' },
          { key: 'name', header: 'Nombre', type: 'text', required: true, example: 'Sede Norte' },
          { key: 'members_count', header: 'Personas', type: 'number', readOnly: true },
        ],
      },
    },
    {
      key: 'audit',
      label: 'Auditoría',
      description: 'Quién hizo qué',
      group: 'Actividad',
      report: { columns: [{ id: 'date', header: 'Fecha' }], filters: [] },
      data: null,
    },
  ],
};

const op = (patch: Partial<Operation>): Operation => ({
  id: 'op-1',
  kind: 'export',
  resource: 'branches',
  resource_label: 'Sedes',
  format: 'xlsx',
  status: 'ready',
  filename: 'sedes.xlsx',
  content_type: null,
  result: null,
  error: null,
  params: { layout: 'report' },
  size: 2048,
  created_at: '2026-12-10T00:00:00.000Z',
  completed_at: '2026-12-10T00:00:05.000Z',
  ...patch,
});

let wrapper: VueWrapper | null = null;

async function mountView(query: Record<string, string> = {}) {
  mocks.query = query;
  wrapper = mount(OperationsView, {
    global: { stubs: { AuthenticatedLayout: { template: '<div><slot /></div>' } } },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}

const button = (label: string) =>
  wrapper!.findAll('button').find((b) => b.text().replace(/\s+/g, ' ').trim() === label);

beforeEach(() => {
  Object.values(mocks).forEach((m) => typeof m === 'function' && 'mockReset' in m && m.mockReset());
  mocks.catalog.mockResolvedValue(CATALOG);
  mocks.list.mockResolvedValue({ success: true, data: [] });
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
});

describe('OperationsView · importar', () => {
  it('lista solo recursos importables y explica las columnas del archivo', async () => {
    await mountView();
    expect(wrapper!.text()).toContain('¿Qué quieres importar?');
    expect(wrapper!.find('[role="radiogroup"][aria-label="Empresa"]').exists()).toBe(true);
    expect(wrapper!.text()).not.toContain('Quién hizo qué');

    await wrapper!.find('.resource-card').trigger('click');
    await button('Continuar')!.trigger('click');

    expect(wrapper!.text()).toContain('Prepara el archivo de sedes');
    expect(wrapper!.text()).toContain('Columnas del archivo (2)'); // sin la de solo lectura
    expect(wrapper!.text()).toContain('Obligatoria');
    expect(wrapper!.findAll('input[name="import-mode"]')).toHaveLength(3);
  });

  it('abre directo en el recurso pedido desde otra vista', async () => {
    await mountView({ tab: 'import', resource: 'branches' });
    expect(wrapper!.text()).toContain('Prepara el archivo de sedes');
  });

  it('revisa el archivo antes de importar y luego lo envía con el modo elegido', async () => {
    mocks.previewImport.mockResolvedValue({
      resource: 'branches',
      mode: 'upsert',
      fileName: 'sedes.xlsx',
      totalRows: 3,
      headers: { matched: [{ header: 'Nombre', field: 'name', label: 'Nombre' }], unknown: ['Color'], missingRequired: [] },
      counts: { create: 1, update: 1, skip: 0, error: 1 },
      rows: [
        { row: 4, key: 'X', action: 'error', message: 'Falta el nombre' },
        { row: 2, key: 'Norte', action: 'update' },
        { row: 3, key: 'Sur', action: 'create', notes: ['Pasará a ser la sede principal'] },
      ],
      truncated: false,
    });
    mocks.startImport.mockResolvedValue(op({ id: 'op-9', kind: 'import', status: 'pending' }));
    await mountView({ resource: 'branches' });

    await wrapper!.find('input[name="import-mode"][value="upsert"]').setValue(true);
    const input = wrapper!.find('input[type="file"]');
    const file = new File(['x'], 'sedes.xlsx');
    Object.defineProperty(input.element, 'files', { value: [file] });
    await input.trigger('change');
    await button('Revisar archivo')!.trigger('click');
    await flushPromises();

    expect(mocks.previewImport).toHaveBeenCalledWith('branches', file, 'upsert');
    const text = wrapper!.text();
    expect(text).toContain('Revisa antes de importar');
    expect(text).toContain('Falta el nombre');
    expect(text).toContain('Pasará a ser la sede principal');
    expect(text).toContain('Color'); // columna que se ignorará

    await button('Importar 2 filas')!.trigger('click');
    await flushPromises();
    expect(mocks.startImport).toHaveBeenCalledWith('branches', file, 'upsert');
    expect(mocks.replace).toHaveBeenCalledWith({ query: expect.objectContaining({ tab: 'history' }) });
  });
});

describe('OperationsView · exportar', () => {
  it('pide un reporte con filtros y columnas elegidas', async () => {
    mocks.requestExport.mockResolvedValue(op({ status: 'pending' }));
    await mountView({ tab: 'export' });

    const checkboxes = wrapper!.findAll('.columns-list input[type="checkbox"]');
    await checkboxes[1]!.setValue(false);
    await button('Generar exportación')!.trigger('click');
    await flushPromises();

    expect(mocks.requestExport).toHaveBeenCalledWith('branches', {
      layout: 'report',
      format: 'xlsx',
      filters: {},
      columns: ['name'],
    });
  });

  it('exporta datos para reimportar y genera la copia completa', async () => {
    mocks.requestExport.mockResolvedValue(op({ status: 'pending' }));
    mocks.requestWorkbook.mockResolvedValue(op({ resource: 'workbook', status: 'pending' }));
    await mountView({ tab: 'export' });

    await wrapper!.find('input[name="export-layout"][value="data"]').setValue(true);
    await button('Generar exportación')!.trigger('click');
    await flushPromises();
    expect(mocks.requestExport).toHaveBeenCalledWith('branches', expect.objectContaining({ layout: 'data', columns: undefined }));

    const workbookButton = wrapper!.findAll('button').find((b) => b.text().includes('Generar copia completa'))!;
    await workbookButton.trigger('click');
    await flushPromises();
    expect(mocks.requestWorkbook).toHaveBeenCalledWith(['branches']);
  });
});

describe('OperationsView · historial', () => {
  it('muestra el resultado de las importaciones y las acciones de cada operación', async () => {
    mocks.list.mockResolvedValue({
      success: true,
      data: [
        op({
          id: 'op-imp',
          kind: 'import',
          filename: 'revisar-sedes.xlsx',
          params: { mode: 'upsert', fileName: 'sedes.xlsx' },
          result: {
            counts: { create: 3, update: 1, skip: 0, error: 1 },
            rows: [{ row: 5, key: 'X', action: 'error', message: 'Correo inválido' }],
          },
        }),
        op({ id: 'op-run', kind: 'import', status: 'processing', filename: null, progress: { processed: 25, total: 100 } }),
        op({ id: 'op-exp' }),
      ],
    });
    mocks.retry.mockResolvedValue(op({ id: 'op-new', status: 'pending' }));
    mocks.remove.mockResolvedValue(undefined);
    await mountView({ tab: 'history' });

    const text = wrapper!.text();
    expect(text).toContain('Importación · Crear y actualizar · sedes.xlsx');
    expect(text).toContain('3 creados');
    expect(text).toContain('1 con error');
    expect(text).toContain('Descargar filas para revisar');
    expect(text).toContain('25 de 100 filas');
    expect(text).toContain('1 en curso');
    expect(text).toContain('2 KB');

    await wrapper!.findAll('button').find((b) => b.text().includes('Generar de nuevo'))!.trigger('click');
    await flushPromises();
    expect(mocks.retry).toHaveBeenCalledWith('op-exp');

    await wrapper!.find('button[aria-label="Eliminar Sedes del historial"]').trigger('click');
    await flushPromises();
    expect(mocks.remove).toHaveBeenCalled();
  });

  it('filtra por tipo de operación', async () => {
    mocks.list.mockResolvedValue({
      success: true,
      data: [op({ id: 'a', kind: 'import', resource_label: 'Miembros' }), op({ id: 'b', resource_label: 'Auditoría' })],
    });
    await mountView({ tab: 'history' });
    await wrapper!.findAll('.history-filter')[1]!.trigger('click');
    await nextTick();
    expect(wrapper!.text()).toContain('Miembros');
    expect(wrapper!.text()).not.toContain('Auditoría');
  });
});
