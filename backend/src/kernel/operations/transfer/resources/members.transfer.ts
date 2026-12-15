import { Injectable } from '@nestjs/common';
import { MemberService } from '../../../../members/member.service.js';
import { MemberRepository } from '../../../../members/repositories/member.repository.js';
import { MEMBER_EXPORT_COLUMNS } from '../../../../members/member-export.columns.js';
import { InvitationsService } from '../../../../invitations/invitations.service.js';
import { RoleRepository } from '../../../../rbac/repositories/role.repository.js';
import { BranchService } from '../../../../branches/branches.service.js';
import { Permissions } from '../../../../common/constants/permissions.js';
import { SystemRoles } from '../../../../common/constants/roles.js';
import { matchKey } from '../transfer-values.js';
import {
  RowError,
  type ParsedRow,
  type ReportExportParams,
  type RowPlan,
  type TransferDefinition,
  type TransferScope,
} from '../transfer.types.js';
import { SEARCH_FILTER, STATUS_FILTER } from './shared.js';

interface MemberInfo {
  id: string;
  name: string;
  email: string;
  roles: string[];
  status: string;
  last_login_at?: string | Date | null;
}

interface MembersCtx {
  members: Map<string, MemberInfo>;
  invitations: Map<string, { id: string; name: string | null; roles: string[] }>;
  rolesByName: Map<string, { id: string; name: string }>;
  branchesByKey: Map<string, { id: string; label: string }>;
  branchNamesByUser: Map<string, string[]>;
  actorEmail: string | null;
}

interface MemberPayload {
  email: string;
  name?: string;
  roleIds?: string[];
  branchIds?: string[];
  status?: 'active' | 'inactive';
  target: { kind: 'member'; userId: string } | { kind: 'invitation' } | { kind: 'new' };
}

@Injectable()
export class MembersTransfer implements TransferDefinition<MembersCtx, MemberPayload> {
  readonly key = 'members';
  readonly label = 'Miembros';
  readonly description = 'Personas con acceso a la empresa, sus roles y sedes. Importar envía invitaciones.';
  readonly group = 'Empresa';
  readonly sheetName = 'Miembros';
  readonly fileBase = 'miembros';

  constructor(
    private readonly memberService: MemberService,
    private readonly memberRepository: MemberRepository,
    private readonly invitations: InvitationsService,
    private readonly roles: RoleRepository,
    private readonly branches: BranchService,
  ) {}

  readonly report = {
    permission: Permissions.USERS.READ,
    columns: MEMBER_EXPORT_COLUMNS.map(({ id, header }) => ({ id, header })),
    filters: [SEARCH_FILTER, STATUS_FILTER()],
    generate: (scope: TransferScope, params: ReportExportParams) =>
      this.memberService.exportMembers(
        scope.companyId,
        { search: params.filters.search, status: params.filters.status, roleId: params.filters.roleId },
        { sortBy: params.sortBy, sortDir: params.sortDir },
        params.format,
        params.columns,
      ),
  };

  readonly data = {
    readPermission: Permissions.USERS.READ,
    createPermission: Permissions.USERS.CREATE,
    updatePermission: Permissions.USERS.UPDATE,
    keyHint: 'por el Correo.',
    maxRows: 500,
    importNotice:
      'Cada persona nueva recibe una invitación por correo y ocupa un cupo del plan mientras esté pendiente. El rol Owner no se asigna por importación.',
    fields: [
      { key: 'email', header: 'Correo', aliases: ['email', 'correo_electronico', 'usuario'], type: 'email' as const, required: true, maxLength: 255, example: 'ana@empresa.co', width: 30 },
      { key: 'name', header: 'Nombre', aliases: ['nombre_completo'], type: 'text' as const, maxLength: 150, example: 'Ana Gómez', description: 'Solo para invitaciones nuevas; la persona puede cambiarlo al aceptar.', width: 26 },
      { key: 'roles', header: 'Roles', aliases: ['rol'], type: 'list' as const, required: true, example: 'Analista, Viewer', description: 'Nombres de rol separados por coma (ver hoja "Valores"). Al actualizar, reemplaza los roles actuales.', width: 26 },
      { key: 'branches', header: 'Sedes', aliases: ['sede'], type: 'list' as const, example: 'BOG-01, Sede Norte', description: 'Código o nombre de la sede, separados por coma. Sin sedes, la persona ve todas.', width: 26 },
      {
        key: 'status',
        header: 'Estado',
        type: 'enum' as const,
        options: [
          { value: 'active', label: 'Activo' },
          { value: 'inactive', label: 'Inactivo' },
        ],
        example: 'Activo',
        description: 'Solo para miembros existentes: Inactivo bloquea su acceso a la empresa.',
      },
      { key: 'last_login_at', header: 'Último acceso', type: 'text' as const, readOnly: true, width: 20 },
      { key: 'pending', header: 'Invitación pendiente', type: 'boolean' as const, readOnly: true },
    ],

    loadContext: async (scope: TransferScope): Promise<MembersCtx> => {
      const [members, invitations, roles, branches, assignments] = await Promise.all([
        this.memberRepository.findForExport(scope.companyId, {}, { sortBy: 'name', sortDir: 'asc' }),
        this.invitations.listPendingDetailed(scope.companyId),
        this.roles.findAll(scope.companyId),
        this.branches.listForTransfer(scope.companyId),
        this.branches.listAssignments(scope.companyId),
      ]);
      const ctx: MembersCtx = {
        members: new Map(),
        invitations: new Map(),
        rolesByName: new Map(),
        branchesByKey: new Map(),
        branchNamesByUser: new Map(),
        actorEmail: null,
      };
      for (const member of members as MemberInfo[]) {
        ctx.members.set(member.email.toLowerCase(), { ...member, roles: member.roles ?? [] });
        if (member.id === scope.actorId) ctx.actorEmail = member.email.toLowerCase();
      }
      for (const invitation of invitations) {
        ctx.invitations.set(invitation.email.toLowerCase(), {
          id: invitation.id,
          name: invitation.name,
          roles: invitation.roles ?? [],
        });
      }
      for (const role of roles) ctx.rolesByName.set(matchKey(role.name), { id: role.id, name: role.name });
      const branchLabel = new Map<string, string>();
      for (const branch of branches) {
        const label = branch.code ?? branch.name;
        branchLabel.set(branch.id, label);
        ctx.branchesByKey.set(matchKey(branch.name), { id: branch.id, label });
        if (branch.code) ctx.branchesByKey.set(matchKey(branch.code), { id: branch.id, label });
      }
      for (const { user_id, branch_id } of assignments) {
        const label = branchLabel.get(branch_id);
        if (!label) continue;
        ctx.branchNamesByUser.set(user_id, [...(ctx.branchNamesByUser.get(user_id) ?? []), label]);
      }
      return ctx;
    },

    exportRows: async (_scope: TransferScope, ctx: MembersCtx) => [
      ...[...ctx.members.values()].map((member) => ({
        email: member.email,
        name: member.name,
        roles: member.roles,
        branches: ctx.branchNamesByUser.get(member.id) ?? [],
        status: member.status === 'inactive' ? 'inactive' : 'active',
        last_login_at: member.last_login_at
          ? new Date(member.last_login_at).toISOString().slice(0, 16).replace('T', ' ')
          : 'Nunca',
        pending: false,
      })),
      ...[...ctx.invitations.entries()].map(([email, invitation]) => ({
        email,
        name: invitation.name ?? undefined,
        roles: invitation.roles,
        branches: [],
        status: undefined,
        last_login_at: undefined,
        pending: true,
      })),
    ],

    referenceLists: (ctx: MembersCtx) => [
      {
        title: 'Roles',
        values: [...ctx.rolesByName.values()].map((r) => r.name).filter((n) => n !== SystemRoles.OWNER),
      },
      { title: 'Sedes (código o nombre)', values: [...new Set([...ctx.branchesByKey.values()].map((b) => b.label))] },
    ],

    plan: (row: ParsedRow, ctx: MembersCtx): RowPlan<MemberPayload> => {
      const email = row.email as string;
      if (!email) throw new RowError('Falta el correo');

      const roleNames = (row.roles as string[] | undefined) ?? [];
      const roleIds = roleNames.map((name) => {
        const role = ctx.rolesByName.get(matchKey(name));
        if (!role) throw new RowError(`El rol "${name}" no existe en la empresa`);
        if (role.name === SystemRoles.OWNER) throw new RowError('El rol Owner no se asigna por importación');
        return role.id;
      });

      const branchNames = (row.branches as string[] | undefined) ?? [];
      const branchIds = branchNames.map((name) => {
        const branch = ctx.branchesByKey.get(matchKey(name));
        if (!branch) throw new RowError(`La sede "${name}" no existe`);
        return branch.id;
      });

      const status = row.status as 'active' | 'inactive' | undefined;
      const member = ctx.members.get(email);
      const base = {
        email,
        name: row.name as string | undefined,
        roleIds: roleIds.length ? roleIds : undefined,
        branchIds: branchIds.length ? branchIds : undefined,
      };

      if (member) {
        const plan: RowPlan<MemberPayload> = {
          key: email,
          existingId: member.id,
          existsLabel: 'Ya es miembro',
          payload: { ...base, status, target: { kind: 'member', userId: member.id } },
          notes: [],
        };
        const changesAccess = Boolean(base.roleIds || base.branchIds || status);
        if (email === ctx.actorEmail && changesAccess) {
          plan.skipReason = 'Es tu propia cuenta: cambia tu acceso desde Miembros';
        } else if (member.roles.includes(SystemRoles.OWNER) && changesAccess) {
          plan.skipReason = 'Es Owner: cambia su acceso desde Miembros';
        }
        if (status === 'inactive' && member.status !== 'inactive') plan.notes!.push('Se desactivará su acceso');
        if (status === 'active' && member.status === 'inactive') plan.notes!.push('Se reactivará su acceso (ocupa un cupo)');
        return plan;
      }

      const invitation = ctx.invitations.get(email);
      if (invitation) {
        return {
          key: email,
          existingId: invitation.id,
          existsLabel: 'Ya tiene una invitación pendiente',
          notes: ['Se reenviará la invitación con los datos del archivo'],
          payload: {
            ...base,
            name: base.name ?? invitation.name ?? undefined,
            roleIds:
              base.roleIds ??
              invitation.roles.map((name) => ctx.rolesByName.get(matchKey(name))?.id).filter((id): id is string => !!id),
            target: { kind: 'invitation' },
          },
        };
      }

      return {
        key: email,
        existingId: null,
        notes: [
          'Recibirá una invitación por correo',
          ...(status ? ['El estado se ignora: la persona queda activa al aceptar'] : []),
        ],
        payload: { ...base, target: { kind: 'new' } },
      };
    },

    apply: async (
      _action: 'create' | 'update',
      plan: RowPlan<MemberPayload>,
      _ctx: MembersCtx,
      scope: TransferScope,
    ) => {
      const { payload } = plan;
      if (payload.target.kind === 'member') {
        if (payload.roleIds || payload.status) {
          await this.memberService.updateMember(scope.companyId, payload.target.userId, {
            roleIds: payload.roleIds,
            status: payload.status,
          });
        }
        if (payload.branchIds) {
          await this.memberService.setMemberBranches(scope.companyId, payload.target.userId, payload.branchIds);
        }
        return;
      }
      await this.invitations.create(scope.companyId, scope.actorId, {
        email: payload.email,
        name: payload.name,
        roleIds: payload.roleIds ?? [],
        branchIds: payload.branchIds,
      });
    },
  };
}
