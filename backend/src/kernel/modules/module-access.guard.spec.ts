import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { ModuleAccessGuard } from './module-access.guard.js';
import type { ModuleRegistryService } from './module-registry.service.js';

function context(headers: Record<string, string> = { 'x-company-id': 'c-1' }) {
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function guard(required: string | undefined, enabledCodes: string[]) {
  const reflector = { getAllAndOverride: vi.fn().mockReturnValue(required) } as unknown as Reflector;
  const getEnabledModules = vi
    .fn()
    .mockResolvedValue(enabledCodes.map((code) => ({ code, status: 'enabled' })));
  const registry = { getEnabledModules } as unknown as ModuleRegistryService;
  return { guard: new ModuleAccessGuard(reflector, registry), getEnabledModules };
}

describe('ModuleAccessGuard', () => {
  it('deja pasar cuando el endpoint no exige módulo', async () => {
    const { guard: g, getEnabledModules } = guard(undefined, []);
    await expect(g.canActivate(context())).resolves.toBe(true);
    expect(getEnabledModules).not.toHaveBeenCalled();
  });

  it('deja pasar si la empresa tiene el módulo', async () => {
    const { guard: g } = guard('energy.analytics', ['core.users', 'energy.analytics']);
    await expect(g.canActivate(context())).resolves.toBe(true);
  });

  it('bloquea con MODULE_NOT_ENABLED si la empresa no tiene el módulo', async () => {
    const { guard: g } = guard('energy.analytics', ['core.users']);
    await expect(g.canActivate(context())).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'MODULE_NOT_ENABLED' }),
    });
  });

  it('exige x-company-id', async () => {
    const { guard: g } = guard('energy.analytics', ['energy.analytics']);
    await expect(g.canActivate(context({}))).rejects.toThrow('x-company-id');
  });
});
