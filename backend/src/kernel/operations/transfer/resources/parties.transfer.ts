import { Injectable } from '@nestjs/common';
import { PartiesService, PARTIES_MODULE_CODE } from '../../../../parties/parties.service.js';
import type { PartyListItem, PartyRole, PartyStatus, PartyType } from '../../../../parties/parties.types.js';
import { Permissions } from '../../../../common/constants/permissions.js';
import { matchKey } from '../transfer-values.js';
import {
  RowError,
  type ParsedRow,
  type RowPlan,
  type TransferDefinition,
  type TransferScope,
} from '../transfer.types.js';
import { fetchAll } from './shared.js';

interface PartiesCtx {
  byTaxId: Map<string, PartyListItem>;
  byEmail: Map<string, PartyListItem>;
  byName: Map<string, PartyListItem>;
  all: PartyListItem[];
}

interface PartyPayload {
  partyType?: PartyType;
  name?: string;
  legalName?: string;
  taxId?: string;
  email?: string;
  phone?: string;
  roles?: PartyRole[];
  status?: PartyStatus;
  currentRoles: PartyRole[];
}

const ROLE_OPTIONS = [
  { value: 'customer', label: 'Cliente' },
  { value: 'supplier', label: 'Proveedor' },
  { value: 'contractor', label: 'Contratista' },
  { value: 'employee', label: 'Empleado' },
  { value: 'contact', label: 'Contacto' },
];

@Injectable()
export class PartiesTransfer implements TransferDefinition<PartiesCtx, PartyPayload> {
  readonly key = 'parties';
  readonly label = 'Terceros';
  readonly description = 'Clientes, proveedores, contratistas y contactos.';
  readonly group = 'Comercial';
  readonly moduleCode = PARTIES_MODULE_CODE;
  readonly sheetName = 'Terceros';
  readonly fileBase = 'terceros';

  constructor(private readonly parties: PartiesService) {}

  readonly data = {
    readPermission: Permissions.PARTIES.READ,
    createPermission: Permissions.PARTIES.CREATE,
    updatePermission: Permissions.PARTIES.UPDATE,
    keyHint: 'por el Documento fiscal; si no tiene, por el Correo y, por último, por el Nombre.',
    maxRows: 2000,
    fields: [
      { key: 'tax_id', header: 'Documento fiscal', aliases: ['nit', 'rut', 'rfc', 'cuit', 'documento', 'identificacion', 'tax_id'], type: 'text' as const, maxLength: 50, example: '900123456-7', width: 20 },
      { key: 'name', header: 'Nombre', aliases: ['nombre_comercial'], type: 'text' as const, required: true, maxLength: 200, example: 'Ferretería El Tornillo', width: 30 },
      {
        key: 'party_type',
        header: 'Tipo',
        aliases: ['tipo_tercero', 'tipo_persona'],
        type: 'enum' as const,
        required: true,
        options: [
          { value: 'organization', label: 'Organización' },
          { value: 'person', label: 'Persona' },
        ],
        example: 'Organización',
      },
      { key: 'legal_name', header: 'Razón social', aliases: ['razon_social', 'nombre_legal'], type: 'text' as const, maxLength: 255, example: 'El Tornillo S.A.S.', width: 30 },
      { key: 'email', header: 'Correo', aliases: ['email', 'correo_electronico'], type: 'email' as const, maxLength: 255, example: 'compras@tornillo.co', width: 28 },
      { key: 'phone', header: 'Teléfono', aliases: ['telefono', 'celular'], type: 'text' as const, maxLength: 30, example: '+57 300 555 0101' },
      {
        key: 'roles',
        header: 'Relación',
        aliases: ['roles', 'tipo_relacion', 'relacion'],
        type: 'list' as const,
        options: ROLE_OPTIONS,
        example: 'Proveedor, Cliente',
        description: 'Al actualizar, reemplaza las relaciones actuales.',
        width: 24,
      },
      {
        key: 'status',
        header: 'Estado',
        type: 'enum' as const,
        options: [
          { value: 'active', label: 'Activo' },
          { value: 'inactive', label: 'Inactivo' },
        ],
        example: 'Activo',
      },
    ],

    loadContext: async (scope: TransferScope): Promise<PartiesCtx> => {
      const all = await fetchAll((page, limit) =>
        this.parties.list(scope.companyId, { page, limit, sortBy: 'name', sortDir: 'asc' }),
      );
      const ctx: PartiesCtx = { byTaxId: new Map(), byEmail: new Map(), byName: new Map(), all };
      for (const party of all) remember(ctx, party);
      return ctx;
    },

    exportRows: async (_scope: TransferScope, ctx: PartiesCtx) =>
      ctx.all.map((party) => ({
        tax_id: party.tax_id ?? undefined,
        name: party.name,
        party_type: party.party_type,
        legal_name: party.legal_name ?? undefined,
        email: party.email ?? undefined,
        phone: party.phone ?? undefined,
        roles: party.roles ?? [],
        status: party.status,
      })),

    plan: (row: ParsedRow, ctx: PartiesCtx): RowPlan<PartyPayload> => {
      const taxId = row.tax_id as string | undefined;
      const email = row.email as string | undefined;
      const name = row.name as string | undefined;
      if (!taxId && !email && !name) throw new RowError('Indica el Documento fiscal, el Correo o el Nombre');

      const existing =
        (taxId ? ctx.byTaxId.get(matchKey(taxId)) : undefined) ??
        (!taxId && email ? ctx.byEmail.get(email) : undefined) ??
        (!taxId && !email && name ? ctx.byName.get(matchKey(name)) : undefined) ??
        null;

      if (existing && taxId && existing.tax_id && matchKey(existing.tax_id) !== matchKey(taxId)) {
        throw new RowError('El documento fiscal no coincide con el del tercero existente');
      }

      return {
        key: taxId ?? email ?? name!,
        existingId: existing?.id ?? null,
        payload: {
          partyType: row.party_type as PartyType | undefined,
          name,
          legalName: row.legal_name as string | undefined,
          taxId,
          email,
          phone: row.phone as string | undefined,
          roles: row.roles as PartyRole[] | undefined,
          status: row.status as PartyStatus | undefined,
          currentRoles: existing?.roles ?? [],
        },
      };
    },

    apply: async (
      action: 'create' | 'update',
      plan: RowPlan<PartyPayload>,
      ctx: PartiesCtx,
      scope: TransferScope,
    ) => {
      const p = plan.payload;
      if (action === 'create') {
        const created = await this.parties.create(scope.companyId, scope.actorId, {
          partyType: p.partyType!,
          name: p.name!,
          legalName: p.legalName,
          taxId: p.taxId,
          email: p.email,
          phone: p.phone,
          roles: p.roles,
        });
        if (p.status === 'inactive') {
          await this.parties.update(scope.companyId, scope.actorId, created.id, { status: 'inactive' });
        }
        remember(ctx, { ...created, roles: p.roles ?? [] } as unknown as PartyListItem);
        return;
      }

      const id = plan.existingId!;
      await this.parties.update(scope.companyId, scope.actorId, id, {
        partyType: p.partyType,
        name: p.name,
        legalName: p.legalName,
        taxId: p.taxId,
        email: p.email,
        phone: p.phone,
        status: p.status,
      });
      if (p.roles) {
        const wanted = new Set(p.roles);
        for (const role of p.roles) {
          if (!p.currentRoles.includes(role)) await this.parties.addRole(scope.companyId, id, role);
        }
        for (const role of p.currentRoles) {
          if (!wanted.has(role)) await this.parties.removeRole(scope.companyId, id, role);
        }
      }
    },
  };
}

function remember(ctx: PartiesCtx, party: PartyListItem): void {
  if (party.tax_id) ctx.byTaxId.set(matchKey(party.tax_id), party);
  if (party.email) ctx.byEmail.set(party.email.toLowerCase(), party);
  ctx.byName.set(matchKey(party.name), party);
}
