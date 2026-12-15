/**
 * Auditoría en lenguaje claro: cada registro como una frase
 * ("Ana creó el rol Analista"), su área, su tono y los cambios legibles.
 *
 * La categoría viene calculada por el backend (`category`); si falta (logs de
 * versiones anteriores del API) se calcula aquí con las mismas reglas que
 * `backend/src/audit/audit-filters.ts`. Mantener ambas en sintonía.
 */
import type { AuditLog } from '@/types/audit';

export type AuditCategory = 'team' | 'roles' | 'company' | 'plan' | 'security' | 'modules';
export type AuditTone = 'create' | 'update' | 'delete' | 'security' | 'failed' | 'read';

export const AUDIT_CATEGORY_OPTIONS: { value: AuditCategory; label: string }[] = [
  { value: 'team', label: 'Equipo' },
  { value: 'roles', label: 'Roles y permisos' },
  { value: 'company', label: 'Empresa y sedes' },
  { value: 'plan', label: 'Plan y módulos' },
  { value: 'security', label: 'Cuenta y seguridad' },
  { value: 'modules', label: 'Módulos de negocio' },
];

const SECURITY_ACTION = /^(USER_|TOKEN_|PASSWORD_|TEMPORARY_PASSWORD|ACCOUNT_|ADMIN_PASSWORD|EMAIL_|PROFILE_)/;

export function auditCategory(log: Pick<AuditLog, 'action' | 'category'>): AuditCategory {
  if (log.category && AUDIT_CATEGORY_OPTIONS.some((c) => c.value === log.category)) {
    return log.category as AuditCategory;
  }
  const a = log.action.toLowerCase();
  if (a.includes('/companies/users') || a.includes('/invitations')) return 'team';
  if (
    SECURITY_ACTION.test(log.action) ||
    a.includes('/api/auth/') ||
    a.includes('/two-factor') ||
    a.includes('/notifications') ||
    a.includes('/api/audit')
  )
    return 'security';
  if (a.includes('/roles') || a.includes('/permissions')) return 'roles';
  if (a.includes('/entitlements') || a.includes('/api/modules') || a.includes('/api/admin') || a.includes('/api/features'))
    return 'plan';
  if (a.includes('/companies/analyses')) return 'modules';
  if (a.includes('/companies') || a.includes('/company-settings')) return 'company';
  return 'modules';
}

export function auditCategoryLabel(category: AuditCategory): string {
  return AUDIT_CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? 'Otros';
}

// --- Frase --------------------------------------------------------------

export interface AuditDescription {
  actor: string;
  /** Verbo y complemento sin el actor: "creó el rol". */
  verb: string;
  /** Nombre del registro afectado, si se conoce. */
  object: string | null;
  category: AuditCategory;
  tone: AuditTone;
  failed: boolean;
  /** Motivo del fallo devuelto por el servidor. */
  failureReason: string | null;
  /** Consulta (GET): se muestra atenuada. */
  isRead: boolean;
}

/** Acciones de dominio registradas por el backend sin ruta HTTP. */
const DOMAIN_VERBS: Record<string, string> = {
  USER_LOGIN: 'inició sesión',
  USER_LOGOUT: 'cerró sesión',
  TOKEN_REFRESHED: 'renovó su sesión',
  PASSWORD_CHANGED: 'cambió su contraseña',
  TEMPORARY_PASSWORD_CHANGED: 'cambió su contraseña temporal',
  PASSWORD_RESET_REQUESTED: 'pidió recuperar su contraseña',
  PASSWORD_RESET_COMPLETED: 'recuperó su contraseña',
  ADMIN_PASSWORD_RESET: 'reseteó la contraseña de',
  ACCOUNT_LOCKED: 'quedó bloqueado por intentos fallidos',
  PROFILE_UPDATED: 'actualizó su perfil',
  EMAIL_VERIFIED: 'verificó su correo',
  EMAIL_CHANGE_REQUESTED: 'pidió cambiar su correo',
  EMAIL_CHANGE_CONFIRMED: 'confirmó su nuevo correo',
  DATA_IMPORTED: 'importó',
};

/** "Sedes (sedes.xlsx): 3 creados, 1 actualizado" a partir del resumen auditado. */
function importObject(values: Record<string, unknown> | null | undefined): string {
  const v = values ?? {};
  const count = (key: string, one: string, many: string) => {
    const n = Number(v[key] ?? 0);
    return n > 0 ? `${n} ${n === 1 ? one : many}` : '';
  };
  const parts = [
    count('created', 'creado', 'creados'),
    count('updated', 'actualizado', 'actualizados'),
    count('skipped', 'omitido', 'omitidos'),
    count('failed', 'con error', 'con error'),
  ].filter(Boolean);
  const label = typeof v.resourceLabel === 'string' ? v.resourceLabel.toLowerCase() : 'datos';
  const file = typeof v.fileName === 'string' && v.fileName ? ` (${v.fileName})` : '';
  return `${label}${file}: ${parts.join(', ') || 'sin cambios'}`;
}

/** Recursos de los módulos de negocio, por segmento de ruta. */
const MODULE_RESOURCES: Record<string, string> = {
  analyses: 'un análisis',
  projects: 'un proyecto',
  shares: 'un enlace compartido',
  documents: 'un documento',
  parties: 'un tercero',
  catalog: 'el catálogo',
  estimating: 'un presupuesto de obra',
  budgets: 'un presupuesto',
  takeoff: 'una medición',
  execution: 'la ejecución de obra',
  operations: 'una operación',
  ai: 'una consulta de IA',
};

const METHOD_VERBS: Record<string, { create: string; update: string; delete: string; read: string }> = {
  default: { create: 'creó', update: 'editó', delete: 'eliminó', read: 'consultó' },
};

function methodOf(action: string): string {
  const first = action.split(' ')[0] ?? '';
  return /^(GET|POST|PUT|PATCH|DELETE)$/.test(first) ? first : '';
}

function toneOf(method: string): AuditTone {
  if (method === 'POST') return 'create';
  if (method === 'PUT' || method === 'PATCH') return 'update';
  if (method === 'DELETE') return 'delete';
  return 'read';
}

function valuesOf(log: AuditLog): Record<string, unknown> {
  return { ...(log.old_values ?? {}), ...(log.new_values ?? {}) };
}

function objectName(log: AuditLog): string | null {
  const v = valuesOf(log);
  const name = v.name ?? v.email ?? v.title ?? v.code;
  return typeof name === 'string' && name.trim() ? name : null;
}

function changed(log: AuditLog, key: string): boolean {
  const oldV = log.old_values?.[key];
  const newV = log.new_values?.[key];
  return log.new_values != null && key in log.new_values && JSON.stringify(oldV) !== JSON.stringify(newV);
}

function teamVerb(log: AuditLog, path: string, method: string): string {
  if (path.includes('/export')) return 'exportó la lista de miembros';
  if (path.includes('/invitations')) {
    if (path.includes('/resend')) return 'reenvió la invitación a';
    if (path.includes('/accept')) return 'aceptó la invitación al equipo';
    if (method === 'DELETE') return 'revocó la invitación de';
    if (method === 'POST') return 'invitó a';
    return 'consultó las invitaciones';
  }
  if (path.includes('/reset-password')) return 'reseteó la contraseña de';
  if (path.includes('/branches')) return method === 'GET' ? 'consultó las sedes de' : 'cambió las sedes de';
  if (method === 'POST') return 'agregó al equipo a';
  if (method === 'DELETE') return 'quitó del equipo a';
  if (method === 'PUT' || method === 'PATCH') {
    if (changed(log, 'status')) return log.new_values?.status === 'inactive' ? 'desactivó a' : 'reactivó a';
    if (changed(log, 'roleIds') || changed(log, 'role_ids') || changed(log, 'roles')) return 'cambió los roles de';
    return 'actualizó los datos de';
  }
  return 'consultó el equipo';
}

function securityVerb(path: string, method: string): string {
  if (path.includes('/login')) return 'inició sesión';
  if (path.includes('/logout')) return 'cerró sesión';
  if (path.includes('/refresh')) return 'renovó su sesión';
  if (path.includes('/sessions/revoke-others')) return 'cerró sus sesiones en otros dispositivos';
  if (path.includes('/sessions')) return method === 'DELETE' ? 'cerró una sesión en otro dispositivo' : 'consultó sus sesiones';
  if (path.includes('/change-temporary-password')) return 'cambió su contraseña temporal';
  if (path.includes('/change-password')) return 'cambió su contraseña';
  if (path.includes('/forgot-password') || path.includes('/request-password-reset')) return 'pidió recuperar su contraseña';
  if (path.includes('/reset-password')) return 'recuperó su contraseña';
  if (path.includes('/verify-email')) return 'verificó su correo';
  if (path.includes('/email/resend')) return 'pidió otro enlace de verificación';
  if (path.includes('/email/cancel')) return 'canceló el cambio de correo';
  if (path.includes('/register')) return 'creó su cuenta';
  if (path.includes('/two-factor')) return 'cambió la verificación en dos pasos';
  if (path.includes('/notifications')) {
    if (path.includes('/preferences')) return method === 'GET' ? 'consultó sus avisos' : 'cambió sus preferencias de avisos';
    return method === 'GET' ? 'consultó sus notificaciones' : 'marcó notificaciones como leídas';
  }
  if (path.includes('/api/audit')) return path.includes('/export') ? 'exportó la auditoría' : 'consultó la auditoría';
  if (path.includes('/profile')) return method === 'GET' ? 'consultó su perfil' : 'actualizó su perfil';
  return method === 'GET' ? 'consultó su cuenta' : 'cambió algo de su cuenta';
}

function rolesVerb(path: string, method: string): string {
  if (path.includes('/permissions') && method === 'GET') return 'consultó los permisos';
  const verbs = { POST: 'creó el rol', PUT: 'editó el rol', PATCH: 'editó el rol', DELETE: 'eliminó el rol' } as Record<string, string>;
  return verbs[method] ?? 'consultó los roles';
}

function companyVerb(path: string, method: string): string {
  if (path.includes('/export')) return path.includes('/branches') ? 'exportó las sedes' : 'exportó datos de la empresa';
  if (path.includes('/branches')) {
    const verbs = { POST: 'creó la sede', PUT: 'editó la sede', PATCH: 'editó la sede', DELETE: 'eliminó la sede' } as Record<string, string>;
    return verbs[method] ?? 'consultó las sedes';
  }
  if (path.includes('/company-settings')) return method === 'GET' ? 'consultó la configuración' : 'cambió la configuración de la empresa';
  if (path.includes('/logo')) return 'cambió el logo de la empresa';
  if (method === 'POST') return 'creó la empresa';
  if (method === 'DELETE') return 'eliminó la empresa';
  if (method === 'PUT' || method === 'PATCH') return 'actualizó los datos de la empresa';
  return 'consultó la empresa';
}

function planVerb(path: string, method: string): string {
  if (method === 'GET') return 'consultó el plan y los módulos';
  if (path.includes('/enable') || path.includes('/activate')) return 'activó el módulo';
  if (path.includes('/disable') || path.includes('/deactivate')) return 'desactivó el módulo';
  if (path.includes('/subscription') || path.includes('/change-plan')) return 'cambió el plan';
  if (path.includes('/plans')) {
    const verbs = { POST: 'creó el plan', PUT: 'editó el plan', PATCH: 'editó el plan', DELETE: 'eliminó el plan' } as Record<string, string>;
    return verbs[method] ?? 'cambió el plan';
  }
  return 'cambió el plan o los módulos';
}

function modulesVerb(path: string, method: string): string {
  if (path.includes('/export')) return 'exportó datos de un módulo';
  const segments = path.split(/[/?]/).filter(Boolean);
  // El último segmento conocido describe mejor el recurso ("/projects/:id/shares").
  const resourceKey = [...segments].reverse().find((s) => s in MODULE_RESOURCES);
  const resource = resourceKey ? MODULE_RESOURCES[resourceKey] : 'un registro';
  const verbs = METHOD_VERBS.default!;
  const tone = toneOf(method);
  if (tone === 'read') return `consultó ${resourceKey ? resource!.replace(/^(un|una) /, 'los ') : 'un módulo'}`;
  return `${verbs[tone as 'create' | 'update' | 'delete']} ${resource}`;
}

export function actorName(log: AuditLog): string {
  return log.user_name || log.user_email || (log.user_id ? 'Usuario eliminado' : 'Sistema');
}

export function describeAuditEvent(log: AuditLog): AuditDescription {
  const category = auditCategory(log);
  const method = methodOf(log.action);
  const path = method ? log.action.slice(method.length).trim().toLowerCase() : '';
  const failed = (log.response_status ?? 0) >= 400;
  const failureReason =
    failed && typeof log.response_data?.message === 'string' ? (log.response_data.message as string) : null;

  let verb: string;
  if (!method) {
    verb = DOMAIN_VERBS[log.action] ?? log.action.toLowerCase().replace(/_/g, ' ');
  } else if (category === 'team') verb = teamVerb(log, path, method);
  else if (category === 'security') verb = securityVerb(path, method);
  else if (category === 'roles') verb = rolesVerb(path, method);
  else if (category === 'company') verb = companyVerb(path, method);
  else if (category === 'plan') verb = planVerb(path, method);
  else verb = modulesVerb(path, method);

  const isExport = path.includes('/export');
  const isRead = method === 'GET' && !isExport;
  // Los verbos sobre la propia cuenta no llevan objeto ("Ana inició sesión").
  const takesObject = !isRead && !isExport && !/su |sus |sesión|cuenta|la empresa$/.test(verb);
  const isImport = log.action === 'DATA_IMPORTED';
  const object = isImport
    ? importObject(log.new_values as Record<string, unknown> | null)
    : takesObject
      ? objectName(log)
      : null;
  // Sin nombre del registro la frase no debe quedar colgando ("desactivó a").
  if (!object && / (a|de)$/.test(verb)) verb = `${verb} un miembro`;

  let tone: AuditTone = method ? toneOf(method) : isImport ? 'update' : 'security';
  if (category === 'security' && !isRead && !isImport) tone = 'security';
  if (isExport) tone = 'read';
  if (failed) tone = 'failed';

  return { actor: actorName(log), verb, object, category, tone, failed, failureReason, isRead };
}

/** Frase completa en texto plano (exportaciones, lectores de pantalla, Panel). */
export function auditSentence(log: AuditLog): string {
  const d = describeAuditEvent(log);
  const base = `${d.actor} ${d.verb}${d.object ? ` ${d.object}` : ''}`;
  return d.failed ? `Intento fallido: ${base}` : base;
}

// --- Cambios ------------------------------------------------------------

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  email: 'Correo',
  phone: 'Teléfono',
  position: 'Cargo',
  status: 'Estado',
  roles: 'Roles',
  roleIds: 'Roles',
  role_ids: 'Roles',
  branchIds: 'Sedes',
  branch_ids: 'Sedes',
  permissions: 'Permisos',
  permissionIds: 'Permisos',
  description: 'Descripción',
  color: 'Color',
  document_type: 'Tipo de documento',
  document_number: 'Número de documento',
  must_change_password: 'Debe cambiar la contraseña',
  is_active: 'Activo',
  isActive: 'Activo',
  address: 'Dirección',
  city: 'Ciudad',
  state: 'Departamento',
  country: 'País',
  tax_id: 'NIT',
  timezone: 'Zona horaria',
  locale: 'Idioma',
  currency: 'Moneda',
  logo_url: 'Logo',
  avatar_url: 'Foto',
  expiresAt: 'Vence',
  expires_at: 'Vence',
  is_main: 'Sede principal',
};

const VALUE_LABELS: Record<string, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  pending: 'Pendiente',
  true: 'Sí',
  false: 'No',
};

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuditLookups {
  /** id → nombre (roles, sedes, permisos…). */
  names?: Map<string, string>;
}

export function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key]!;
  const spaced = key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function formatAuditValue(value: unknown, lookups: AuditLookups = {}): string {
  if (value === null || value === undefined || value === '') return 'vacío';
  if (value === '[REDACTED]') return '••••••';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'string') {
    if (ID_PATTERN.test(value)) return lookups.names?.get(value) ?? 'registro';
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) return d.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
    }
    return VALUE_LABELS[value] ?? value;
  }
  if (Array.isArray(value)) return value.map((v) => formatAuditValue(v, lookups)).join(', ') || 'ninguno';
  if (typeof value === 'object') {
    const named = (value as Record<string, unknown>).name;
    return typeof named === 'string' ? named : JSON.stringify(value);
  }
  return String(value);
}

export type AuditChange =
  | { kind: 'value'; field: string; before: string | null; after: string | null }
  | { kind: 'list'; field: string; added: string[]; removed: string[] };

const HIDDEN_FIELDS = new Set(['id', 'company_id', 'companyId', 'user_id', 'userId', 'created_at', 'updated_at', 'password', 'password_hash', 'token']);

/**
 * Cambios legibles. Con antes y después solo lista lo que cambió; con solo
 * uno de los dos (creación o borrado) muestra los datos registrados.
 */
export function auditChanges(log: AuditLog, lookups: AuditLookups = {}): AuditChange[] {
  const oldV = log.old_values ?? null;
  const newV = log.new_values ?? null;
  const keys = new Set([...Object.keys(oldV ?? {}), ...Object.keys(newV ?? {})]);
  const changes: AuditChange[] = [];

  for (const key of keys) {
    if (HIDDEN_FIELDS.has(key)) continue;
    const hasOld = !!oldV && key in oldV;
    const hasNew = !!newV && key in newV;
    const before = hasOld ? oldV![key] : undefined;
    const after = hasNew ? newV![key] : undefined;
    if (hasOld && hasNew && JSON.stringify(before) === JSON.stringify(after)) continue;

    if (Array.isArray(before) || Array.isArray(after)) {
      const prev = Array.isArray(before) ? before : [];
      const next = Array.isArray(after) ? after : [];
      const prevSet = new Set(prev.map((v) => JSON.stringify(v)));
      const nextSet = new Set(next.map((v) => JSON.stringify(v)));
      const added = next.filter((v) => !prevSet.has(JSON.stringify(v))).map((v) => formatAuditValue(v, lookups));
      const removed = prev.filter((v) => !nextSet.has(JSON.stringify(v))).map((v) => formatAuditValue(v, lookups));
      if (added.length || removed.length) changes.push({ kind: 'list', field: fieldLabel(key), added, removed });
      continue;
    }

    changes.push({
      kind: 'value',
      field: fieldLabel(key),
      before: hasOld ? formatAuditValue(before, lookups) : null,
      after: hasNew ? formatAuditValue(after, lookups) : null,
    });
  }
  return changes;
}

// --- Agrupación por día ---------------------------------------------------

function dayKey(date: Date, timeZone?: string): string {
  // en-CA da AAAA-MM-DD, cómodo para comparar.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function auditDayLabel(iso: string, now: Date = new Date(), timeZone?: string): string {
  const date = new Date(iso);
  const key = dayKey(date, timeZone);
  if (key === dayKey(now, timeZone)) return 'Hoy';
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (key === dayKey(yesterday, timeZone)) return 'Ayer';
  const sameYear = dayKey(date, timeZone).slice(0, 4) === dayKey(now, timeZone).slice(0, 4);
  const label = new Intl.DateTimeFormat('es-ES', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export interface AuditDayGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/** Agrupa (ya ordenados de más reciente a más antiguo) por día local. */
export function groupAuditByDay<T extends { created_at: string }>(
  logs: T[],
  now: Date = new Date(),
  timeZone?: string,
): AuditDayGroup<T>[] {
  const groups: AuditDayGroup<T>[] = [];
  for (const log of logs) {
    const key = dayKey(new Date(log.created_at), timeZone);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: auditDayLabel(log.created_at, now, timeZone), items: [] };
      groups.push(group);
    }
    group.items.push(log);
  }
  return groups;
}

export function auditTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
