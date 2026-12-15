export interface AuditLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  new_values?: Record<string, any>;
  old_values?: Record<string, any>;
  response_status?: number;
  response_data?: Record<string, any>;
  duration_ms?: number;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
  user_id?: string;
  user_name?: string;
  user_email?: string;
  /** Área calculada por el backend (team, roles, company, plan, security, modules). */
  category?: string;
}

/** Paginada por cursor: sin `total`, el backend no lo calcula. */
export interface AuditLogResponse {
  success: boolean;
  data: AuditLog[];
  nextCursor: string | null;
  hasNext: boolean;
  limit: number;
}

export interface AuditFilters {
  entityType?: string;
  action?: string;
  userId?: string;
  from?: string;
  to?: string;
  /** `changes` (por defecto en el backend) oculta consultas; `all` las incluye. */
  kind?: 'changes' | 'all';
  category?: string;
  /** Nombre o correo de quien actuó o del registro afectado. */
  search?: string;
  failed?: boolean;
}

/** `GET /audit/summary`: últimos `days` días, solo cambios. */
export interface AuditSummary {
  days: number;
  changes: number;
  people: number;
  failed: number;
}
