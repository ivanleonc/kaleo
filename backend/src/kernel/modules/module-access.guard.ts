import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { COMPANY_ID_HEADER } from '../../common/constants/headers.js';
import { ModuleRegistryService } from './module-registry.service.js';
import { REQUIRED_MODULE_KEY } from './require-module.decorator.js';

/**
 * Bloquea el acceso a un módulo que la empresa no tiene asignado.
 *
 * Complementa a `PermissionsGuard`: el permiso dice qué puede hacer el usuario
 * y este guard dice si la empresa tiene el módulo. Un módulo en `read_only`
 * pasa; las escrituras las sigue validando `EntitlementService`.
 */
@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly moduleRegistry: ModuleRegistryService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const moduleCode = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_MODULE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!moduleCode) return true;

    const request = context.switchToHttp().getRequest();
    const companyId: string | undefined = request.headers?.[COMPANY_ID_HEADER];
    if (!companyId) {
      throw new BadRequestException('Falta el header x-company-id');
    }

    const enabled = await this.moduleRegistry.getEnabledModules(companyId);
    if (enabled.some((module) => module.code === moduleCode)) return true;

    throw new HttpException(
      {
        statusCode: HttpStatus.FORBIDDEN,
        message: 'Este módulo no está habilitado para la empresa',
        code: 'MODULE_NOT_ENABLED',
        moduleCode,
      },
      HttpStatus.FORBIDDEN,
    );
  }
}
