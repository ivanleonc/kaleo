import { apiClient } from '@/api/axios';
import { fetchExportFile, type ExportedFile, type ExportFormat } from '@/api/export';
import type { AuditFilters, AuditLogResponse, AuditSummary } from '@/types/audit';

function appendFilters(query: URLSearchParams, f: AuditFilters) {
  if (f.entityType) query.set('entityType', f.entityType);
  if (f.action) query.set('action', f.action);
  if (f.userId) query.set('userId', f.userId);
  if (f.from) query.set('from', f.from);
  if (f.to) query.set('to', f.to);
  if (f.kind) query.set('kind', f.kind);
  if (f.category) query.set('category', f.category);
  if (f.search) query.set('search', f.search);
  if (f.failed) query.set('failed', 'true');
}

export const auditService = {
  async getLogs(params: AuditFilters & { limit?: number; cursor?: string | null }): Promise<AuditLogResponse> {
    const query = new URLSearchParams();
    if (params.limit) query.set('limit', String(params.limit));
    if (params.cursor) query.set('cursor', params.cursor);
    appendFilters(query, params);

    const response = await apiClient.get(`/audit/logs?${query.toString()}`);
    return response.data;
  },

  async getSummary(): Promise<{ success: boolean; data: AuditSummary }> {
    const response = await apiClient.get('/audit/summary');
    return response.data;
  },

  async getEntityTypes(): Promise<{ success: boolean; data: string[] }> {
    const response = await apiClient.get('/audit/entity-types');
    return response.data;
  },

  async exportLogs(params: AuditFilters & { format: ExportFormat; columns?: string[] }): Promise<ExportedFile> {
    return fetchExportFile('/audit/logs/export', {
      ...params,
      failed: params.failed ? 'true' : undefined,
      columns: params.columns?.join(','),
    });
  },
};
