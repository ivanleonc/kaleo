/**
 * Filtros de auditoría compartidos por la lista, la exportación y el resumen.
 *
 * La categoría se calcula en SQL a partir de la acción registrada
 * ("POST /api/roles", "USER_LOGIN"...), así filtra y viaja en cada fila sin
 * migrar datos. El orden de las reglas importa: la primera que coincide gana.
 * Mantener en sintonía con `frontend/src/utils/audit-describe.ts`.
 */
export const AUDIT_CATEGORIES = ['team', 'roles', 'company', 'plan', 'security', 'modules'] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AUDIT_KINDS = ['changes', 'all'] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export const AUDIT_CATEGORY_SQL = `(CASE
  WHEN al.action = 'DATA_IMPORTED' THEN (CASE al.new_values->>'resource'
    WHEN 'members' THEN 'team' WHEN 'branches' THEN 'company' ELSE 'modules' END)
  WHEN al.action ILIKE '%/companies/users%' OR al.action ILIKE '%/invitations%' THEN 'team'
  WHEN al.action ~ '^(USER_|TOKEN_|PASSWORD_|TEMPORARY_PASSWORD|ACCOUNT_|ADMIN_PASSWORD|EMAIL_|PROFILE_)'
    OR al.action ILIKE '%/api/auth/%' OR al.action ILIKE '%/two-factor%'
    OR al.action ILIKE '%/notifications%' OR al.action ILIKE '%/api/audit%' THEN 'security'
  WHEN al.action ILIKE '%/roles%' OR al.action ILIKE '%/permissions%' THEN 'roles'
  WHEN al.action ILIKE '%/entitlements%' OR al.action ILIKE '%/api/modules%'
    OR al.action ILIKE '%/api/admin%' OR al.action ILIKE '%/api/features%' THEN 'plan'
  WHEN al.action ILIKE '%/companies/analyses%' THEN 'modules'
  WHEN al.action ILIKE '%/companies%' OR al.action ILIKE '%/company-settings%' THEN 'company'
  ELSE 'modules'
END)`;

/**
 * "Cambios": todo menos consultas (GET) y renovaciones de sesión. Las
 * exportaciones sí cuentan, aunque sean GET: sacan datos de la empresa.
 */
const CHANGES_ONLY_SQL = `((al.action NOT ILIKE 'GET %' OR al.action ILIKE '%/export%')
  AND al.action <> 'TOKEN_REFRESHED' AND al.action NOT ILIKE '%/auth/refresh%')`;

export interface AuditFilterParams {
  companyId: string;
  entityType?: string;
  action?: string;
  userId?: string;
  from?: string;
  to?: string;
  kind?: AuditKind;
  category?: AuditCategory;
  /** Nombre o correo de quien actuó o del registro afectado. */
  search?: string;
  /** Solo intentos fallidos (respuesta 4xx/5xx). */
  failed?: boolean;
}

/** Ventana por defecto cuando no se indica `from`. */
export const AUDIT_DEFAULT_DAYS = 30;

/**
 * Arma el WHERE (requiere `audit_logs al` y `LEFT JOIN users u`). Devuelve el
 * siguiente índice de placeholder libre para que el llamador agregue los suyos.
 */
export function buildAuditWhere(params: AuditFilterParams, now: Date = new Date()) {
  const conditions: string[] = ['al.company_id = $1'];
  const values: unknown[] = [params.companyId];
  let idx = 2;
  const add = (clause: string, value: unknown) => {
    conditions.push(clause.replaceAll('$?', `$${idx}`));
    values.push(value);
    idx++;
  };

  if (params.entityType) add('al.entity_type = $?', params.entityType);
  if (params.action) add('al.action ILIKE $?', `%${params.action}%`);
  if (params.userId) add('al.user_id = $?', params.userId);

  if (params.from) {
    add('al.created_at >= $?', params.from);
  } else {
    const defaultFrom = new Date(now);
    defaultFrom.setDate(defaultFrom.getDate() - AUDIT_DEFAULT_DAYS);
    add('al.created_at >= $?', defaultFrom.toISOString());
  }
  if (params.to) add('al.created_at <= $?', params.to);

  if (params.kind === 'changes') conditions.push(CHANGES_ONLY_SQL);
  if (params.category) add(`${AUDIT_CATEGORY_SQL} = $?`, params.category);
  if (params.search) {
    add(
      `(u.name ILIKE $? OR u.email ILIKE $?
        OR al.new_values->>'name' ILIKE $? OR al.new_values->>'email' ILIKE $?
        OR al.old_values->>'name' ILIKE $? OR al.old_values->>'email' ILIKE $?)`,
      `%${params.search}%`,
    );
  }
  if (params.failed) conditions.push('al.response_status >= 400');

  return { where: conditions.join(' AND '), values, nextIndex: idx };
}

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  team: 'Equipo',
  roles: 'Roles y permisos',
  company: 'Empresa y sedes',
  plan: 'Plan y módulos',
  security: 'Cuenta y seguridad',
  modules: 'Módulos de negocio',
};

export function auditCategoryLabel(category: string | null | undefined): string {
  return CATEGORY_LABELS[category as AuditCategory] ?? 'Otros';
}
