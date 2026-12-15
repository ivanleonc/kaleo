/**
 * Texto legible para un registro de auditoría a partir de su acción HTTP
 * ("POST /api/roles" → "Rol creado"). Lo usan Auditoría y el Panel.
 */
import type { BadgeVariant } from '@/types/ui';

export function auditMethod(action: string): string {
  return action.split(' ')[0] ?? 'UNKNOWN';
}

const ENTITY_LABELS: Record<string, Record<string, string>> = {
  member: { POST: 'Miembro agregado', PUT: 'Miembro actualizado', PATCH: 'Miembro actualizado', DELETE: 'Miembro eliminado', GET: 'Miembros consultados' },
  branch: { POST: 'Sede creada', PUT: 'Sede actualizada', PATCH: 'Sede actualizada', DELETE: 'Sede eliminada', GET: 'Sedes consultadas' },
  role: { POST: 'Rol creado', PUT: 'Rol actualizado', PATCH: 'Rol actualizado', DELETE: 'Rol eliminado', GET: 'Roles consultados' },
  permission: { POST: 'Permiso actualizado', PUT: 'Permiso actualizado', PATCH: 'Permiso actualizado', DELETE: 'Permiso eliminado', GET: 'Permisos consultados' },
  company: { POST: 'Empresa creada', PUT: 'Empresa actualizada', PATCH: 'Empresa actualizada', DELETE: 'Empresa eliminada', GET: 'Empresa consultada' },
};

export function describeAuditAction(action: string): string {
  const method = auditMethod(action);
  const path = action.slice(method.length).trim().toLowerCase();

  if (path.includes('/login')) return 'Inicio de sesión';
  if (path.includes('/logout')) return 'Cierre de sesión';
  if (path.includes('/refresh')) return 'Sesión renovada';
  if (path.includes('/forgot-password') || path.includes('/request-password-reset'))
    return 'Recuperación de contraseña solicitada';
  if (path.includes('/reset-password')) return 'Contraseña restablecida';
  if (path.includes('/change-temporary-password')) return 'Contraseña temporal cambiada';
  if (path.includes('/change-password')) return 'Contraseña cambiada';
  if (path.includes('/verify-email') || path.includes('/email/verify')) return 'Correo verificado';
  if (path.includes('/register')) return 'Cuenta registrada';
  if (path.includes('/profile')) return method === 'GET' ? 'Perfil consultado' : 'Perfil actualizado';

  const entity = /\/members|\/users/.test(path)
    ? 'member'
    : /\/branches/.test(path)
      ? 'branch'
      : /\/roles/.test(path)
        ? 'role'
        : /\/permissions/.test(path)
          ? 'permission'
          : /\/companies/.test(path)
            ? 'company'
            : null;

  if (!entity) return method;
  return ENTITY_LABELS[entity]?.[method] ?? method;
}

export function auditActionVariant(action: string): BadgeVariant {
  const method = auditMethod(action);
  if (method === 'POST') return 'success';
  if (method === 'PUT' || method === 'PATCH') return 'info';
  if (method === 'DELETE') return 'danger';
  return 'neutral';
}
