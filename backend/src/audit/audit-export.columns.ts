import type { ExportColumn } from '../common/export/export.types.js';
import { auditCategoryLabel } from './audit-filters.js';

export interface AuditExportRow {
  action: string;
  entity_type: string;
  entity_id: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  response_status: number | null;
  duration_ms: number | null;
  created_at: string;
  user_name: string | null;
  user_email: string | null;
  category?: string | null;
}

const DOMAIN_ACTIONS: Record<string, string> = {
  USER_LOGIN: 'Inició sesión',
  USER_LOGOUT: 'Cerró sesión',
  TOKEN_REFRESHED: 'Renovó la sesión',
  PASSWORD_CHANGED: 'Cambió su contraseña',
  TEMPORARY_PASSWORD_CHANGED: 'Cambió su contraseña temporal',
  PASSWORD_RESET_REQUESTED: 'Pidió recuperar su contraseña',
  PASSWORD_RESET_COMPLETED: 'Recuperó su contraseña',
  ADMIN_PASSWORD_RESET: 'Reseteó una contraseña',
  ACCOUNT_LOCKED: 'Cuenta bloqueada por intentos fallidos',
  PROFILE_UPDATED: 'Actualizó su perfil',
  EMAIL_VERIFIED: 'Verificó su correo',
  EMAIL_CHANGE_REQUESTED: 'Pidió cambiar su correo',
  EMAIL_CHANGE_CONFIRMED: 'Confirmó su nuevo correo',
};

const METHOD_VERBS: Record<string, string> = {
  POST: 'Creó',
  PUT: 'Actualizó',
  PATCH: 'Actualizó',
  DELETE: 'Eliminó',
  GET: 'Consultó',
};

function subjectOf(row: AuditExportRow): string {
  const values = (row.new_values ?? row.old_values ?? {}) as Record<string, unknown>;
  const name = values.name ?? values.email;
  return typeof name === 'string' ? name : '';
}

/** Descripción legible para la exportación ("Eliminó · Roles y permisos: Analista"). */
export function describeAuditRow(row: AuditExportRow): string {
  const domain = DOMAIN_ACTIONS[row.action];
  const method = row.action.split(' ')[0] ?? '';
  const verb = domain
    ?? (row.action.includes('/export') ? 'Exportó' : METHOD_VERBS[method] ?? row.action);
  const area = domain ? '' : ` · ${auditCategoryLabel(row.category)}`;
  const subject = subjectOf(row);
  const failed = row.response_status !== null && row.response_status >= 400 ? ' (intento fallido)' : '';
  return `${verb}${area}${subject ? `: ${subject}` : ''}${failed}`;
}

function parseUserAgent(ua?: string | null): string {
  if (!ua) return 'Desconocido';
  if (ua.includes('Chrome')) return 'Chrome';
  if (ua.includes('Firefox')) return 'Firefox';
  if (ua.includes('Safari')) return 'Safari';
  if (ua.includes('Edge')) return 'Edge';
  return 'Otro';
}

export const AUDIT_EXPORT_COLUMNS: ExportColumn<AuditExportRow>[] = [
  {
    id: 'created_at',
    header: 'Fecha',
    width: 24,
    value: (row) => new Date(row.created_at).toISOString(),
  },
  {
    id: 'user_name',
    header: 'Usuario',
    width: 24,
    value: (row) => row.user_name || 'N/A',
  },
  {
    id: 'user_email',
    header: 'Email',
    width: 30,
    value: (row) => row.user_email || 'N/A',
  },
  {
    id: 'description',
    header: 'Descripción',
    width: 44,
    value: (row) => describeAuditRow(row),
  },
  {
    id: 'category',
    header: 'Área',
    width: 20,
    value: (row) => auditCategoryLabel(row.category),
  },
  {
    id: 'action',
    header: 'Acción técnica',
    width: 28,
    value: (row) => row.action,
  },
  {
    id: 'response_status',
    header: 'Estado',
    width: 12,
    value: (row) => row.response_status ?? '',
  },
  {
    id: 'duration_ms',
    header: 'Duración (ms)',
    width: 16,
    value: (row) => row.duration_ms ?? '',
  },
  {
    id: 'entity_type',
    header: 'Entidad',
    width: 18,
    value: (row) => row.entity_type,
  },
  {
    id: 'entity_id',
    header: 'ID Entidad',
    width: 38,
    value: (row) => row.entity_id,
  },
  {
    id: 'old_values',
    header: 'Valores Anteriores',
    width: 48,
    value: (row) => (row.old_values ? JSON.stringify(row.old_values) : ''),
  },
  {
    id: 'new_values',
    header: 'Valores Nuevos',
    width: 48,
    value: (row) => (row.new_values ? JSON.stringify(row.new_values) : ''),
  },
  {
    id: 'ip_address',
    header: 'IP',
    width: 20,
    value: (row) => row.ip_address || '',
  },
  {
    id: 'user_agent',
    header: 'Navegador',
    width: 16,
    value: (row) => parseUserAgent(row.user_agent),
  },
];
