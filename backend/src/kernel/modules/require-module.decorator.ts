import { SetMetadata } from '@nestjs/common';

export const REQUIRED_MODULE_KEY = 'requiredModule';

/**
 * Exige que el módulo esté asignado a la empresa activa (plan + selección).
 * Úsalo junto con `ModuleAccessGuard` a nivel de controlador:
 *
 *   @UseGuards(ModuleAccessGuard)
 *   @RequireModule('energy.analytics')
 */
export const RequireModule = (moduleCode: string) =>
  SetMetadata(REQUIRED_MODULE_KEY, moduleCode);
