import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { ModuleRegistryRepository } from './module-registry.repository.js';
import { MODULE_MANIFESTS, MODULE_MANIFESTS_TOKEN } from './module-manifests.js';
import { validateManifests } from './module-manifest.validator.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import type { EnabledModule, ModuleManifest, ModuleStatus } from './module-manifest.types.js';

export interface PermissionModuleInfo {
  module_code: string | null;
  module_name: string | null;
  module_vertical: ModuleManifest['vertical'];
  module_is_core: boolean;
  available: boolean;
}

function permissionPrefix(code: string): string {
  return code.split('.').slice(0, 2).join('.');
}

@Injectable()
export class ModuleRegistryService implements OnModuleInit {
  private readonly logger = new Logger(ModuleRegistryService.name);

  constructor(
    private readonly repository: ModuleRegistryRepository,
    @Inject(MODULE_MANIFESTS_TOKEN) private readonly manifests: ModuleManifest[] = MODULE_MANIFESTS,
    @Optional() private readonly entitlements?: EntitlementService,
  ) {}

  async onModuleInit(): Promise<void> {
    validateManifests(this.manifests);
    await this.repository.syncCatalog(this.manifests);
    this.logger.log(`Module registry sincronizado (${this.manifests.length} módulos)`);
  }

  /**
   * Módulos visibles para la empresa.
   *
   * - Los core siempre están activos (y escribibles).
   * - Un pack incluido en el plan está `enabled` (o `read_only` si la
   *   suscripción venció).
   * - Un pack que salió del plan pero tenía datos/uso previo queda visible
   *   como `read_only`; sus datos no se borran.
   */
  async getEnabledModules(companyId: string): Promise<EnabledModule[]> {
    const available = await this.getAvailableModules(companyId);
    return available.filter((module) => module.status !== 'disabled');
  }

  /**
   * Catálogo visible para la empresa, incluyendo módulos del plan desactivados.
   * El onboarding lo usa para poder volver a activarlos; el sidebar consume
   * `getEnabledModules` y no muestra los `disabled`.
   */
  async getAvailableModules(companyId: string): Promise<EnabledModule[]> {
    const [statuses, planModules, readOnly] = await Promise.all([
      this.repository.getCompanyModuleStatuses(companyId),
      this.entitlements?.getPlanModuleCodes(companyId) ?? Promise.resolve([]),
      this.entitlements?.isReadOnly(companyId) ?? Promise.resolve(false),
    ]);
    const planSet = new Set(planModules);

    return this.manifests.flatMap((manifest) => {
      const explicitStatus = statuses.get(manifest.code);
      let status: ModuleStatus | undefined;

      if (manifest.isCore) {
        status = 'enabled';
      } else if (planSet.has(manifest.code)) {
        status =
          explicitStatus === 'disabled'
            ? 'disabled'
            : readOnly
              ? 'read_only'
              : explicitStatus === 'trial'
                ? 'trial'
                : 'enabled';
      } else if (explicitStatus && explicitStatus !== 'disabled') {
        // Salió del plan: se conserva el acceso de lectura a los datos.
        status = 'read_only';
      }

      if (status === undefined) return [];
      return [{ ...manifest, status }];
    });
  }

  /** Catálogo completo (super-admin). */
  listCatalog(): ModuleManifest[] {
    return this.manifests;
  }

  /**
   * Módulo dueño de un permiso: primero por coincidencia exacta con el
   * manifest y luego por prefijo `<dominio>.<recurso>` (así
   * `construction.projects.budget_read` pertenece a Proyectos aunque el
   * manifest solo liste el CRUD). `undefined` si ningún módulo lo declara.
   */
  findPermissionOwner(permissionCode: string): ModuleManifest | undefined {
    const exact = this.manifests.find((manifest) => manifest.permissions.includes(permissionCode));
    if (exact) return exact;

    const prefix = permissionPrefix(permissionCode);
    return this.manifests.find((manifest) =>
      manifest.permissions.some((permission) => permissionPrefix(permission) === prefix),
    );
  }

  /**
   * Anota cada permiso con su módulo y si la empresa lo tiene. El editor de
   * roles usa `available` para no ofrecer permisos de módulos no asignados.
   */
  async annotatePermissions<T extends { code: string }>(
    companyId: string,
    permissions: T[],
  ): Promise<Array<T & PermissionModuleInfo>> {
    const enabled = new Set((await this.getEnabledModules(companyId)).map((m) => m.code));
    return permissions.map((permission) => {
      const owner = this.findPermissionOwner(permission.code);
      return {
        ...permission,
        module_code: owner?.code ?? null,
        module_name: owner?.name ?? null,
        module_vertical: owner?.vertical ?? null,
        module_is_core: owner?.isCore ?? true,
        available: owner ? enabled.has(owner.code) : true,
      };
    });
  }

  async setModuleEnabled(
    companyId: string,
    moduleCode: string,
    enabled: boolean,
  ): Promise<{ code: string; status: ModuleStatus }> {
    const manifest = this.manifests.find((item) => item.code === moduleCode);
    if (!manifest) throw new NotFoundException('Módulo no encontrado');
    if (manifest.isCore) {
      throw new BadRequestException('Los módulos core siempre están habilitados');
    }

    if (enabled && this.entitlements) {
      await this.entitlements.assertPlanModule(companyId, moduleCode);
    }

    const statuses = await this.repository.getCompanyModuleStatuses(companyId);

    if (enabled) {
      this.assertDependenciesEnabled(manifest, statuses);
    } else {
      this.assertNoEnabledDependents(manifest, statuses);
    }

    const status = await this.repository.setCompanyModule(companyId, moduleCode, enabled);
    return { code: moduleCode, status };
  }

  async getModuleConfig(
    companyId: string,
    moduleCode: string,
  ): Promise<Record<string, unknown>> {
    await this.assertModuleAvailable(companyId, moduleCode);
    return this.repository.getModuleConfig(companyId, moduleCode);
  }

  async setModuleConfig(
    companyId: string,
    moduleCode: string,
    config: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    await this.assertModuleAvailable(companyId, moduleCode);
    if (this.entitlements) {
      await this.entitlements.assertWritableModule(companyId, moduleCode);
    }
    return this.repository.setModuleConfig(companyId, moduleCode, config);
  }

  private async assertModuleAvailable(companyId: string, moduleCode: string) {
    const manifest = this.manifests.find((item) => item.code === moduleCode);
    if (!manifest) throw new NotFoundException('Módulo no encontrado');

    if (manifest.isCore) return;

    const enabled = await this.getEnabledModules(companyId);
    if (!enabled.some((item) => item.code === moduleCode)) {
      throw new BadRequestException('El módulo no está habilitado para esta empresa');
    }
  }

  private assertDependenciesEnabled(
    manifest: ModuleManifest,
    statuses: Map<string, ModuleStatus>,
  ): void {
    for (const dependency of manifest.dependsOn) {
      const dependencyManifest = this.manifests.find((item) => item.code === dependency);
      if (!dependencyManifest) {
        throw new BadRequestException(`Dependencia desconocida: ${dependency}`);
      }
      if (dependencyManifest.isCore) continue;

      const status = statuses.get(dependency);
      if (status !== 'enabled' && status !== 'trial' && status !== 'read_only') {
        throw new BadRequestException(
          `El módulo requiere "${dependency}" habilitado primero`,
        );
      }
      this.assertDependenciesEnabled(dependencyManifest, statuses);
    }
  }

  private assertNoEnabledDependents(
    manifest: ModuleManifest,
    statuses: Map<string, ModuleStatus>,
  ): void {
    const dependents = this.manifests.filter(
      (item) =>
        !item.isCore &&
        item.dependsOn.includes(manifest.code) &&
        ['enabled', 'trial', 'read_only'].includes(statuses.get(item.code) ?? ''),
    );

    if (dependents.length > 0) {
      throw new BadRequestException(
        `No se puede deshabilitar: depende de él ${dependents.map((d) => d.code).join(', ')}`,
      );
    }
  }
}
