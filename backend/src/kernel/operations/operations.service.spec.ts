import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { OperationsService } from './operations.service.js';

function createService(overrides: Record<string, unknown> = {}) {
  const repository = {
    get: vi.fn(async () => null),
    list: vi.fn(async () => []),
    remove: vi.fn(async () => true),
    ...overrides,
  } as any;
  return { service: new OperationsService(repository), repository };
}

describe('OperationsService', () => {
  it('lanza 404 si la operación no es del usuario', async () => {
    const { service } = createService();
    await expect(service.get('c-1', 'u-1', 'op-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('elimina solo operaciones terminadas', async () => {
    const { service, repository } = createService({ remove: vi.fn(async () => false) });
    await expect(service.remove('c-1', 'u-1', 'op-1')).rejects.toThrow('todavía en curso');
    expect(repository.remove).toHaveBeenCalledWith('c-1', 'u-1', 'op-1');
  });
});
