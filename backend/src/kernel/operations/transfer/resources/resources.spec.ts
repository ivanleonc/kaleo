import { describe, expect, it, vi } from 'vitest';
import { MembersTransfer } from './members.transfer.js';
import { BranchesTransfer } from './branches.transfer.js';
import { CatalogItemsTransfer } from './catalog-items.transfer.js';

const scope = { companyId: 'c-1', actorId: 'u-me' };

describe('MembersTransfer', () => {
  function setup() {
    const invitations = { listPendingDetailed: vi.fn(async () => [{ id: 'inv-1', email: 'pend@acme.co', name: 'Pepa', roles: ['Viewer'] }]), create: vi.fn(async () => ({})) };
    const memberService = { updateMember: vi.fn(async () => ({})), setMemberBranches: vi.fn(async () => ({})) };
    const transfer = new MembersTransfer(
      memberService as any,
      {
        findForExport: vi.fn(async () => [
          { id: 'u-me', name: 'Yo', email: 'yo@acme.co', roles: ['Admin'], status: 'active' },
          { id: 'u-owner', name: 'Dueña', email: 'owner@acme.co', roles: ['Owner'], status: 'active' },
          { id: 'u-ana', name: 'Ana', email: 'ana@acme.co', roles: ['Viewer'], status: 'active' },
        ]),
      } as any,
      invitations as any,
      { findAll: vi.fn(async () => [{ id: 'r-owner', name: 'Owner' }, { id: 'r-view', name: 'Viewer' }, { id: 'r-an', name: 'Analista' }]) } as any,
      {
        listForTransfer: vi.fn(async () => [{ id: 'b-1', name: 'Sede Norte', code: 'NOR' }]),
        listAssignments: vi.fn(async () => [{ user_id: 'u-ana', branch_id: 'b-1' }]),
      } as any,
    );
    return { transfer, invitations, memberService };
  }

  it('resuelve roles y sedes por nombre o código y bloquea el rol Owner', async () => {
    const { transfer } = setup();
    const ctx = await transfer.data.loadContext(scope);

    const plan = await transfer.data.plan({ email: 'nuevo@acme.co', roles: ['analista'], branches: ['nor'] }, ctx);
    expect(plan.existingId).toBeNull();
    expect(plan.payload).toMatchObject({ roleIds: ['r-an'], branchIds: ['b-1'], target: { kind: 'new' } });

    expect(() => transfer.data.plan({ email: 'x@acme.co', roles: ['Owner'] }, ctx)).toThrow('Owner no se asigna');
    expect(() => transfer.data.plan({ email: 'x@acme.co', roles: ['Gerente'] }, ctx)).toThrow('no existe');
    expect(() => transfer.data.plan({ email: 'x@acme.co', roles: ['Viewer'], branches: ['Sur'] }, ctx)).toThrow('La sede "Sur"');
  });

  it('no cambia el acceso propio ni el de un Owner', async () => {
    const { transfer } = setup();
    const ctx = await transfer.data.loadContext(scope);
    expect(transfer.data.plan({ email: 'yo@acme.co', status: 'inactive' }, ctx).skipReason).toContain('tu propia cuenta');
    expect(transfer.data.plan({ email: 'owner@acme.co', roles: ['Viewer'] }, ctx).skipReason).toContain('Owner');
  });

  it('actualiza miembros existentes y reenvía invitaciones pendientes conservando sus roles', async () => {
    const { transfer, invitations, memberService } = setup();
    const ctx = await transfer.data.loadContext(scope);

    const member = transfer.data.plan({ email: 'ana@acme.co', roles: ['Analista'], branches: ['Sede Norte'] }, ctx);
    await transfer.data.apply('update', member, ctx, scope);
    expect(memberService.updateMember).toHaveBeenCalledWith('c-1', 'u-ana', { roleIds: ['r-an'], status: undefined });
    expect(memberService.setMemberBranches).toHaveBeenCalledWith('c-1', 'u-ana', ['b-1']);

    const pending = transfer.data.plan({ email: 'pend@acme.co' }, ctx);
    expect(pending.existsLabel).toBe('Ya tiene una invitación pendiente');
    await transfer.data.apply('update', pending, ctx, scope);
    expect(invitations.create).toHaveBeenCalledWith('c-1', 'u-me', expect.objectContaining({ email: 'pend@acme.co', roleIds: ['r-view'], name: 'Pepa' }));
  });

  it('exporta miembros e invitaciones con sus sedes', async () => {
    const { transfer } = setup();
    const ctx = await transfer.data.loadContext(scope);
    const rows = await transfer.data.exportRows(scope, ctx);
    expect(rows.find((r) => r.email === 'ana@acme.co')).toMatchObject({ branches: ['NOR'], pending: false });
    expect(rows.find((r) => r.email === 'pend@acme.co')).toMatchObject({ pending: true, roles: ['Viewer'] });
  });
});

describe('BranchesTransfer', () => {
  const transfer = new BranchesTransfer(
    {
      listForTransfer: vi.fn(async () => [{ id: 'b-1', name: 'Norte', code: 'NOR', is_main: true, is_active: true }]),
    } as any,
    { findForExport: vi.fn(async () => [{ id: 'u-1', name: 'Ana', email: 'ana@acme.co' }]) } as any,
  );

  it('reconoce por código, valida el responsable y la sede principal', async () => {
    const ctx = await transfer.data.loadContext(scope);
    expect(transfer.data.plan({ code: 'nor', name: 'Norte 2' }, ctx).existingId).toBe('b-1');
    expect(transfer.data.plan({ name: 'Sur', manager_email: 'ana@acme.co' }, ctx).payload.manager_user_id).toBe('u-1');
    expect(() => transfer.data.plan({ name: 'Sur', manager_email: 'otro@acme.co' }, ctx)).toThrow('no es un miembro activo');
    expect(() => transfer.data.plan({ name: 'Sur', is_main: true, is_active: false }, ctx)).toThrow('inactiva');
  });
});

describe('CatalogItemsTransfer', () => {
  const items = {
    listItems: vi.fn(async () => ({ data: [{ id: 'i-1', sku: 'CEM-001' }], total: 1 })),
    listCategories: vi.fn(async () => [{ id: 'cat-1', name: 'Materiales' }]),
    createCategory: vi.fn(async (_c: string, input: { name: string }) => ({ id: 'cat-new', name: input.name })),
    createItem: vi.fn(async (_c: string, _u: string, input: any) => ({ id: 'i-2', sku: input.sku })),
  };
  const catalog = {
    listUnits: vi.fn(async () => [{ id: 'un-1', code: 'und', name: 'Unidad' }]),
    listTaxRates: vi.fn(async () => [{ id: 'tx-1', code: 'IVA19', name: 'IVA 19%' }]),
    listCurrencies: vi.fn(async () => [{ code: 'COP', is_active: true }]),
  };
  const transfer = new CatalogItemsTransfer(items as any, catalog as any);

  it('resuelve unidad, impuesto y moneda; crea categorías nuevas una sola vez', async () => {
    const ctx = await transfer.data.loadContext(scope);
    expect(transfer.data.plan({ sku: 'cem-001' }, ctx).existingId).toBe('i-1');
    expect(() => transfer.data.plan({ sku: 'X', unit: 'kg' }, ctx)).toThrow('La unidad "kg"');
    expect(() => transfer.data.plan({ sku: 'X', currency: 'USD' }, ctx)).toThrow('moneda');

    const row = { sku: 'ARE-1', name: 'Arena', item_type: 'product', unit: 'UND', tax: 'iva19', cost: 10, price: 12, currency: 'cop', category: 'Agregados' };
    const first = transfer.data.plan(row, ctx);
    expect(first.notes).toEqual(['Se creará la categoría "Agregados"']);
    expect(first.payload).toMatchObject({ unitId: 'un-1', taxRateId: 'tx-1', currencyCode: 'COP', isStockable: true });

    await transfer.data.apply('create', first, ctx, scope);
    await transfer.data.apply('create', transfer.data.plan({ ...row, sku: 'ARE-2' }, ctx), ctx, scope);
    expect(items.createCategory).toHaveBeenCalledTimes(1);
    expect(items.createItem).toHaveBeenLastCalledWith('c-1', 'u-me', expect.objectContaining({ categoryId: 'cat-new' }));
  });
});
