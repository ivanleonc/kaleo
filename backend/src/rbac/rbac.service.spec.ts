import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RbacService } from './rbac.service.js';

const GLOBAL_ADMIN = { id: 'r-admin', name: 'Admin', company_id: null };
const COMPANY_ROLE = { id: 'r-own', name: 'Analista', company_id: 'c-1' };
const OTHER_COMPANY_ROLE = { id: 'r-other', name: 'Ajeno', company_id: 'c-2' };

function createService() {
  const roles = new Map<string, any>(
    [GLOBAL_ADMIN, COMPANY_ROLE, OTHER_COMPANY_ROLE].map((role) => [role.id, role]),
  );
  const roleRepository = {
    findById: vi.fn(async (id: string) => roles.get(id) ?? null),
    findByName: vi.fn(async () => null),
    create: vi.fn(async (name: string, companyId?: string) => ({ id: 'r-new', name, company_id: companyId ?? null })),
    update: vi.fn(async () => undefined),
    setPermissions: vi.fn(async () => undefined),
    getPermissions: vi.fn(async () => []),
    delete: vi.fn(async () => undefined),
  };
  const service = new RbacService({} as any, roleRepository as any);
  return { service, roleRepository };
}

describe('RbacService: roles globales', () => {
  it('impide que una empresa edite un rol global (Admin/Viewer)', async () => {
    const { service, roleRepository } = createService();

    await expect(
      service.updateRole('r-admin', { name: 'Admin', permissionIds: [] }, 'c-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateRolePermissions('r-admin', [], 'c-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(roleRepository.setPermissions).not.toHaveBeenCalled();
  });

  it('permite al super-admin editar un rol global', async () => {
    const { service, roleRepository } = createService();

    await service.updateRolePermissions('r-admin', ['p-1'], 'c-1', true);
    expect(roleRepository.setPermissions).toHaveBeenCalledWith('r-admin', ['p-1']);
  });

  it('permite editar y eliminar roles de la propia empresa', async () => {
    const { service, roleRepository } = createService();

    await service.updateRole('r-own', { description: 'x', permissionIds: ['p-1'] }, 'c-1');
    await service.deleteRole('r-own', 'c-1');
    expect(roleRepository.setPermissions).toHaveBeenCalledWith('r-own', ['p-1']);
    expect(roleRepository.delete).toHaveBeenCalledWith('r-own');
  });

  it('bloquea roles de otra empresa aunque sea super-admin', async () => {
    const { service } = createService();
    await expect(service.deleteRole('r-other', 'c-1', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('no deja crear roles globales sin empresa salvo super-admin', async () => {
    const { service, roleRepository } = createService();

    await expect(service.createRole('Nuevo', [], undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await service.createRole('Plantilla', [], undefined, undefined, undefined, true);
    expect(roleRepository.create).toHaveBeenCalledWith('Plantilla', undefined, undefined, undefined);
  });
});
