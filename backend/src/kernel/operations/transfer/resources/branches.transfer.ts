import { Injectable } from '@nestjs/common';
import { BranchService } from '../../../../branches/branches.service.js';
import { MemberRepository } from '../../../../members/repositories/member.repository.js';
import { BRANCH_EXPORT_COLUMNS } from '../../../../branches/branch-export.columns.js';
import { Permissions } from '../../../../common/constants/permissions.js';
import type { BranchRow } from '../../../../common/types/db-rows.js';
import { matchKey } from '../transfer-values.js';
import {
  RowError,
  type ParsedRow,
  type RowPlan,
  type TransferDefinition,
  type TransferScope,
} from '../transfer.types.js';
import { STATUS_FILTER, withoutUndefined } from './shared.js';

interface BranchesCtx {
  byCode: Map<string, BranchRow>;
  byName: Map<string, BranchRow>;
  membersByEmail: Map<string, { id: string; name: string }>;
  emailById: Map<string, string>;
  all: BranchRow[];
}

interface BranchPayload {
  name?: string;
  code?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postal_code?: string;
  phone?: string;
  email?: string;
  timezone?: string;
  manager_user_id?: string;
  is_active?: boolean;
  is_main?: boolean;
}

@Injectable()
export class BranchesTransfer implements TransferDefinition<BranchesCtx, BranchPayload> {
  readonly key = 'branches';
  readonly label = 'Sedes';
  readonly description = 'Ubicaciones de la empresa con su responsable y datos de contacto.';
  readonly group = 'Empresa';
  readonly sheetName = 'Sedes';
  readonly fileBase = 'sedes';

  constructor(
    private readonly branches: BranchService,
    private readonly members: MemberRepository,
  ) {}

  readonly report = {
    permission: Permissions.BRANCHES.READ,
    columns: BRANCH_EXPORT_COLUMNS.map(({ id, header }) => ({ id, header })),
    filters: [STATUS_FILTER('Activa', 'Inactiva')],
    generate: (scope: TransferScope, params: Parameters<NonNullable<TransferDefinition['report']>['generate']>[1]) =>
      this.branches.exportBranches(
        scope.companyId,
        { search: params.filters.search, status: params.filters.status },
        { sortBy: params.sortBy, sortDir: params.sortDir },
        params.format,
        params.columns,
      ),
  };

  readonly data = {
    readPermission: Permissions.BRANCHES.READ,
    createPermission: Permissions.BRANCHES.CREATE,
    updatePermission: Permissions.BRANCHES.UPDATE,
    keyHint: 'por el Código; si la fila no tiene código, por el Nombre.',
    maxRows: 1000,
    fields: [
      { key: 'code', header: 'Código', aliases: ['codigo', 'cod'], type: 'text' as const, maxLength: 20, example: 'BOG-01', description: 'Identificador corto y único. Recomendado para actualizar después.' },
      { key: 'name', header: 'Nombre', aliases: ['sede', 'nombre_sede'], type: 'text' as const, required: true, maxLength: 100, example: 'Sede Norte', width: 28 },
      { key: 'address', header: 'Dirección', aliases: ['direccion'], type: 'text' as const, maxLength: 255, example: 'Cra 15 # 93-60', width: 30 },
      { key: 'city', header: 'Ciudad', type: 'text' as const, maxLength: 100, example: 'Bogotá' },
      { key: 'state', header: 'Departamento', aliases: ['estado', 'provincia', 'region'], type: 'text' as const, maxLength: 100, example: 'Cundinamarca' },
      { key: 'country', header: 'País', aliases: ['pais'], type: 'text' as const, maxLength: 100, example: 'Colombia' },
      { key: 'postal_code', header: 'Código postal', aliases: ['codigo_postal', 'cp', 'zip'], type: 'text' as const, maxLength: 20, example: '110221' },
      { key: 'phone', header: 'Teléfono', aliases: ['telefono', 'celular'], type: 'text' as const, maxLength: 30, example: '+57 601 555 0101' },
      { key: 'email', header: 'Correo', aliases: ['correo_electronico', 'email'], type: 'email' as const, maxLength: 255, example: 'norte@empresa.co' },
      { key: 'manager_email', header: 'Correo del responsable', aliases: ['responsable', 'manager', 'correo_responsable'], type: 'email' as const, example: 'ana@empresa.co', description: 'Debe ser un miembro activo de la empresa.', width: 30 },
      { key: 'timezone', header: 'Zona horaria', aliases: ['zona_horaria', 'timezone'], type: 'text' as const, maxLength: 50, example: 'America/Bogota' },
      { key: 'is_active', header: 'Activa', aliases: ['estado_activa', 'activo'], type: 'boolean' as const, example: 'Sí', description: 'Vacío = Sí al crear.' },
      { key: 'is_main', header: 'Principal', aliases: ['sede_principal'], type: 'boolean' as const, example: 'No', description: 'Solo una sede puede ser la principal; marcar otra la reemplaza.' },
      { key: 'members_count', header: 'Personas asignadas', type: 'number' as const, readOnly: true },
    ],

    loadContext: async (scope: TransferScope): Promise<BranchesCtx> => {
      const [branches, members] = await Promise.all([
        this.branches.listForTransfer(scope.companyId),
        this.members.findForExport(scope.companyId, { status: 'active' }, {}),
      ]);
      const ctx: BranchesCtx = {
        byCode: new Map(),
        byName: new Map(),
        membersByEmail: new Map(),
        emailById: new Map(),
        all: branches,
      };
      for (const branch of branches) {
        if (branch.code) ctx.byCode.set(matchKey(branch.code), branch);
        ctx.byName.set(matchKey(branch.name), branch);
      }
      for (const member of members as Array<{ id: string; name: string; email: string }>) {
        ctx.membersByEmail.set(member.email.toLowerCase(), { id: member.id, name: member.name });
        ctx.emailById.set(member.id, member.email);
      }
      return ctx;
    },

    exportRows: async (_scope: TransferScope, ctx: BranchesCtx) =>
      ctx.all.map((branch) => ({
        code: branch.code ?? undefined,
        name: branch.name,
        address: branch.address ?? undefined,
        city: branch.city ?? undefined,
        state: branch.state ?? undefined,
        country: branch.country ?? undefined,
        postal_code: branch.postal_code ?? undefined,
        phone: branch.phone ?? undefined,
        email: branch.email ?? undefined,
        manager_email: branch.manager_user_id ? ctx.emailById.get(branch.manager_user_id) : undefined,
        timezone: branch.timezone ?? undefined,
        is_active: branch.is_active,
        is_main: Boolean(branch.is_main),
        members_count: branch.members_count ?? 0,
      })),

    referenceLists: (ctx: BranchesCtx) => [
      { title: 'Responsables (miembros activos)', values: [...ctx.membersByEmail.keys()].sort() },
      { title: 'Sedes actuales', values: ctx.all.map((b) => (b.code ? `${b.code} · ${b.name}` : b.name)) },
    ],

    plan: (row: ParsedRow, ctx: BranchesCtx): RowPlan<BranchPayload> => {
      const code = row.code as string | undefined;
      const name = row.name as string | undefined;
      const existing =
        (code ? ctx.byCode.get(matchKey(code)) : undefined) ??
        (!code && name ? ctx.byName.get(matchKey(name)) : undefined) ??
        null;
      if (!code && !name) throw new RowError('Indica el Código o el Nombre de la sede');

      // Un código nuevo con un nombre que ya usa otra sede sería un duplicado.
      if (!existing && name && ctx.byName.has(matchKey(name))) {
        const other = ctx.byName.get(matchKey(name))!;
        if (other.code && code && matchKey(other.code) !== matchKey(code)) {
          throw new RowError(`Ya existe la sede "${other.name}" con el código ${other.code}`);
        }
      }

      let manager: string | undefined;
      const managerEmail = row.manager_email as string | undefined;
      if (managerEmail) {
        const member = ctx.membersByEmail.get(managerEmail);
        if (!member) throw new RowError(`El responsable ${managerEmail} no es un miembro activo`);
        manager = member.id;
      }

      const isActive = row.is_active as boolean | undefined;
      const isMain = row.is_main as boolean | undefined;
      if (isMain && isActive === false) {
        throw new RowError('Una sede inactiva no puede ser la principal');
      }

      const notes: string[] = [];
      if (isMain && !existing?.is_main) notes.push('Pasará a ser la sede principal');

      return {
        key: code ?? name!,
        existingId: existing?.id ?? null,
        notes,
        payload: {
          name,
          code,
          address: row.address as string | undefined,
          city: row.city as string | undefined,
          state: row.state as string | undefined,
          country: row.country as string | undefined,
          postal_code: row.postal_code as string | undefined,
          phone: row.phone as string | undefined,
          email: row.email as string | undefined,
          timezone: row.timezone as string | undefined,
          manager_user_id: manager,
          is_active: isActive,
          is_main: isMain,
        },
      };
    },

    apply: async (
      action: 'create' | 'update',
      plan: RowPlan<BranchPayload>,
      ctx: BranchesCtx,
      scope: TransferScope,
    ) => {
      const payload = withoutUndefined(plan.payload);
      if (action === 'create') {
        const { is_active, ...createData } = payload;
        const created = await this.branches.createBranch(scope.companyId, {
          ...createData,
          name: payload.name!,
        });
        if (is_active === false) {
          await this.branches.updateBranch(scope.companyId, created.id, { is_active: false });
        }
        remember(ctx, { ...created, is_active: is_active !== false });
      } else {
        // El dominio valida la sede principal (no se desactiva ni se desmarca).
        const updated = await this.branches.updateBranch(scope.companyId, plan.existingId!, payload);
        if (updated) remember(ctx, updated);
      }
    },
  };
}

function remember(ctx: BranchesCtx, branch: BranchRow): void {
  ctx.all = [...ctx.all.filter((b) => b.id !== branch.id), branch];
  if (branch.code) ctx.byCode.set(matchKey(branch.code), branch);
  ctx.byName.set(matchKey(branch.name), branch);
}
