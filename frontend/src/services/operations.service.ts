import { apiClient } from '@/api/axios';
import { fetchExportFile, type ExportedFile } from '@/api/export';
import type {
  ExportRequest,
  ImportMode,
  ImportPreview,
  Operation,
  TransferCatalog,
} from '@/types/operation';

interface Envelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

function fileForm(file: File, mode: ImportMode): FormData {
  const form = new FormData();
  form.append('file', file);
  form.append('mode', mode);
  return form;
}

export const operationsService = {
  async list(): Promise<Envelope<Operation[]>> {
    const response = await apiClient.get<Envelope<Operation[]>>('/operations');
    return response.data;
  },

  /** Recursos que el usuario puede importar o exportar. */
  async catalog(): Promise<TransferCatalog> {
    const response = await apiClient.get<Envelope<TransferCatalog>>('/operations/catalog');
    return response.data.data;
  },

  async downloadTemplate(resource: string, format: 'csv' | 'xlsx'): Promise<ExportedFile> {
    return fetchExportFile(`/operations/imports/${resource}/template`, { format });
  },

  /** Valida el archivo sin escribir nada. */
  async previewImport(resource: string, file: File, mode: ImportMode): Promise<ImportPreview> {
    const response = await apiClient.post<Envelope<ImportPreview>>(
      `/operations/imports/${resource}/preview`,
      fileForm(file, mode),
    );
    return response.data.data;
  },

  async startImport(resource: string, file: File, mode: ImportMode): Promise<Operation> {
    const response = await apiClient.post<Envelope<Operation>>(
      `/operations/imports/${resource}`,
      fileForm(file, mode),
    );
    return response.data.data;
  },

  async requestExport(resource: string, request: ExportRequest): Promise<Operation> {
    const response = await apiClient.post<Envelope<Operation>>(`/operations/exports/${resource}`, request);
    return response.data.data;
  },

  /** Copia completa: una hoja por recurso (vacío = todos los disponibles). */
  async requestWorkbook(resources: string[]): Promise<Operation> {
    return this.requestExport('workbook', { layout: 'data', format: 'xlsx', columns: resources });
  },

  async retry(id: string): Promise<Operation> {
    const response = await apiClient.post<Envelope<Operation>>(`/operations/${id}/retry`);
    return response.data.data;
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/operations/${id}`);
  },

  async download(id: string): Promise<ExportedFile> {
    return fetchExportFile(`/operations/${id}/download`);
  },
};
