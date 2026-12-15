import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator.js';
import { SystemRoles } from '../constants/roles.js';
import { COMPANY_ID_HEADER } from '../constants/headers.js';

/**
 * Compatibilidad durante la migración a `core.*`: acepta el código legacy
 * `users:read` cuando se exige `core.users.read`.
 */
function legacyPermission(code: string): string | null {
  const match = /^core\.([a-z]+)\.([a-z]+)$/.exec(code);
  return match ? `${match[1]}:${match[2]}` : null;
}

/** Usuario autenticado tal como lo deja la estrategia JWT en `request.user`. */
export interface PermissionSubject {
  permissions?: string[];
  roles?: string[];
  companyPermissions?: Record<string, string[]>;
  companyRoles?: Record<string, string[]>;
  isSuperAdmin?: boolean;
}

/**
 * Misma regla que el guard, para chequeos que dependen de datos de la
 * petición (ej: el recurso de una importación): Owner y super-admin pasan.
 */
export function userHasPermission(
  user: PermissionSubject | undefined,
  companyId: string | undefined,
  permission: string,
): boolean {
  if (!user) return false;
  const roles = companyId ? (user.companyRoles?.[companyId] ?? []) : (user.roles ?? []);
  if (roles.includes(SystemRoles.OWNER) || user.isSuperAdmin === true) return true;
  const granted = companyId ? (user.companyPermissions?.[companyId] ?? []) : (user.permissions ?? []);
  if (granted.includes(permission)) return true;
  const legacy = legacyPermission(permission);
  return legacy !== null && granted.includes(legacy);
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Usuario no autenticado');
    }

    // Los permisos van por empresa: `user.permissions` del token solo refleja
    // la primera empresa, así que usarlo haría que un miembro de la empresa A
    // pasara el control al operar sobre la empresa B.
    const companyId: string | undefined = request.headers?.[COMPANY_ID_HEADER];

    const userPermissions: string[] = companyId
      ? (user.companyPermissions?.[companyId] ?? [])
      : (user.permissions ?? []);

    // Owner bypass
    const userRoles: string[] = companyId
      ? (user.companyRoles?.[companyId] ?? [])
      : (user.roles ?? []);
    if (userRoles.includes(SystemRoles.OWNER)) {
      return true;
    }

    // Super-admin bypass (global): acceso virtual a todas las empresas sin
    // membership. El claim puede tener hasta 15 min de atraso;
    // la revocación del flag invalida sesiones vía blacklist + refresh.
    if (user.isSuperAdmin === true) {
      request.isSuperAdmin = true;
      return true;
    }

    const hasPermission = requiredPermissions.every((perm) => {
      if (userPermissions.includes(perm)) return true;
      const legacy = legacyPermission(perm);
      return legacy !== null && userPermissions.includes(legacy);
    });

    if (!hasPermission) {
      throw new ForbiddenException(
        `Permisos requeridos: ${requiredPermissions.join(', ')}`,
      );
    }

    return true;
  }
}
