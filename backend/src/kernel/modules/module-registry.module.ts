import { Module } from '@nestjs/common';
import { ModuleRegistryController } from './module-registry.controller.js';
import { ModuleRegistryRepository } from './module-registry.repository.js';
import { ModuleRegistryService } from './module-registry.service.js';
import { ModuleAccessGuard } from './module-access.guard.js';
import { MODULE_MANIFESTS, MODULE_MANIFESTS_TOKEN } from './module-manifests.js';
import { EntitlementModule } from '../billing/entitlement.module.js';

@Module({
  imports: [EntitlementModule],
  controllers: [ModuleRegistryController],
  providers: [
    ModuleRegistryRepository,
    ModuleRegistryService,
    ModuleAccessGuard,
    { provide: MODULE_MANIFESTS_TOKEN, useValue: MODULE_MANIFESTS },
  ],
  exports: [ModuleRegistryService, ModuleAccessGuard],
})
export class ModuleRegistryModule {}
