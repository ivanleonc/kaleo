import { Injectable } from '@nestjs/common';
import { CatalogItemsService } from '../../../../catalog/items.service.js';
import { CatalogService, CATALOG_MODULE_CODE } from '../../../../catalog/catalog.service.js';
import type { CatalogItemRow, ItemStatus, ItemType } from '../../../../catalog/items.types.js';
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

interface ItemsCtx {
  bySku: Map<string, CatalogItemRow>;
  categories: Map<string, { id: string; name: string }>;
  units: Map<string, { id: string; code: string; name: string }>;
  taxes: Map<string, { id: string; code: string; name: string }>;
  currencies: Set<string>;
  all: CatalogItemRow[];
}

interface ItemPayload {
  sku: string;
  name?: string;
  description?: string;
  itemType?: ItemType;
  categoryName?: string;
  categoryId?: string | null;
  unitId?: string;
  taxRateId?: string | null;
  cost?: number;
  price?: number;
  currencyCode?: string;
  isStockable?: boolean;
  status?: ItemStatus;
}

@Injectable()
export class CatalogItemsTransfer implements TransferDefinition<ItemsCtx, ItemPayload> {
  readonly key = 'catalog_items';
  readonly label = 'Productos y servicios';
  readonly description = 'Ítems del catálogo con su categoría, unidad, impuesto, costo y precio.';
  readonly group = 'Comercial';
  readonly moduleCode = CATALOG_MODULE_CODE;
  readonly sheetName = 'Productos';
  readonly fileBase = 'productos';

  constructor(
    private readonly items: CatalogItemsService,
    private readonly catalog: CatalogService,
  ) {}

  readonly data = {
    readPermission: Permissions.CATALOG.READ,
    createPermission: Permissions.CATALOG.CREATE,
    updatePermission: Permissions.CATALOG.UPDATE,
    keyHint: 'por el SKU.',
    maxRows: 5000,
    importNotice: 'Las categorías que no existan se crean automáticamente. Unidades e impuestos deben existir (ver hoja "Valores").',
    fields: [
      { key: 'sku', header: 'SKU', aliases: ['codigo', 'referencia', 'ref', 'codigo_producto'], type: 'text' as const, required: true, maxLength: 60, example: 'CEM-001' },
      { key: 'name', header: 'Nombre', aliases: ['producto', 'descripcion_corta'], type: 'text' as const, required: true, maxLength: 200, example: 'Cemento gris 50 kg', width: 32 },
      { key: 'description', header: 'Descripción', aliases: ['descripcion', 'detalle'], type: 'text' as const, maxLength: 1000, width: 36 },
      {
        key: 'item_type',
        header: 'Tipo',
        aliases: ['tipo_item'],
        type: 'enum' as const,
        required: true,
        options: [
          { value: 'product', label: 'Producto' },
          { value: 'service', label: 'Servicio' },
        ],
        example: 'Producto',
      },
      { key: 'category', header: 'Categoría', aliases: ['categoria', 'familia', 'linea'], type: 'text' as const, maxLength: 120, example: 'Materiales', description: 'Si no existe se crea.' },
      { key: 'unit', header: 'Unidad', aliases: ['unidad_medida', 'um', 'unit'], type: 'text' as const, required: true, example: 'und', description: 'Código de la unidad (ver hoja "Valores").' },
      { key: 'tax', header: 'Impuesto', aliases: ['iva', 'impuesto_codigo', 'tax'], type: 'text' as const, example: 'IVA19', description: 'Código del impuesto (ver hoja "Valores").' },
      { key: 'cost', header: 'Costo', aliases: ['costo_unitario'], type: 'number' as const, required: true, min: 0, example: '28500' },
      { key: 'price', header: 'Precio', aliases: ['precio_venta', 'precio_unitario'], type: 'number' as const, required: true, min: 0, example: '34900' },
      { key: 'currency', header: 'Moneda', aliases: ['moneda', 'currency', 'divisa'], type: 'text' as const, required: true, maxLength: 3, example: 'COP' },
      { key: 'is_stockable', header: 'Maneja inventario', aliases: ['inventariable', 'stock'], type: 'boolean' as const, example: 'Sí', description: 'Vacío = Sí para productos y No para servicios.' },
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

    loadContext: async (scope: TransferScope): Promise<ItemsCtx> => {
      const [all, categories, units, taxes, currencies] = await Promise.all([
        fetchAll((page, limit) => this.items.listItems(scope.companyId, { page, limit })),
        this.items.listCategories(scope.companyId),
        this.catalog.listUnits(scope.companyId, {}),
        this.catalog.listTaxRates(scope.companyId, {}),
        this.catalog.listCurrencies(),
      ]);
      const ctx: ItemsCtx = {
        bySku: new Map(all.map((item) => [matchKey(item.sku), item])),
        categories: new Map(categories.map((c) => [matchKey(c.name), { id: c.id, name: c.name }])),
        units: new Map(),
        taxes: new Map(),
        currencies: new Set(currencies.filter((c) => c.is_active).map((c) => c.code.toUpperCase())),
        all,
      };
      for (const unit of units) {
        ctx.units.set(matchKey(unit.code), unit);
        if (!ctx.units.has(matchKey(unit.name))) ctx.units.set(matchKey(unit.name), unit);
      }
      for (const tax of taxes) {
        ctx.taxes.set(matchKey(tax.code), tax);
        if (!ctx.taxes.has(matchKey(tax.name))) ctx.taxes.set(matchKey(tax.name), tax);
      }
      return ctx;
    },

    exportRows: async (_scope: TransferScope, ctx: ItemsCtx) => {
      const taxCode = new Map([...ctx.taxes.values()].map((t) => [t.id, t.code]));
      return ctx.all.map((item) => ({
        sku: item.sku,
        name: item.name,
        description: item.description ?? undefined,
        item_type: item.item_type,
        category: item.category_name ?? undefined,
        unit: item.unit_code,
        tax: item.tax_rate_id ? taxCode.get(item.tax_rate_id) : undefined,
        cost: Number(item.cost),
        price: Number(item.price),
        currency: item.currency_code,
        is_stockable: item.is_stockable,
        status: item.status,
      }));
    },

    referenceLists: (ctx: ItemsCtx) => [
      { title: 'Unidades (código)', values: uniqueLabels(ctx.units.values(), (u) => `${u.code} · ${u.name}`) },
      { title: 'Impuestos (código)', values: uniqueLabels(ctx.taxes.values(), (t) => `${t.code} · ${t.name}`) },
      { title: 'Categorías', values: [...ctx.categories.values()].map((c) => c.name) },
      { title: 'Monedas', values: [...ctx.currencies] },
    ],

    plan: (row: ParsedRow, ctx: ItemsCtx): RowPlan<ItemPayload> => {
      const sku = row.sku as string | undefined;
      if (!sku) throw new RowError('Falta el SKU');
      const existing = ctx.bySku.get(matchKey(sku)) ?? null;
      const notes: string[] = [];

      let unitId: string | undefined;
      if (row.unit) {
        const unit = ctx.units.get(matchKey(row.unit as string));
        if (!unit) throw new RowError(`La unidad "${row.unit}" no existe`);
        unitId = unit.id;
      }

      let taxRateId: string | undefined;
      if (row.tax) {
        const tax = ctx.taxes.get(matchKey(row.tax as string));
        if (!tax) throw new RowError(`El impuesto "${row.tax}" no existe`);
        taxRateId = tax.id;
      }

      let currencyCode: string | undefined;
      if (row.currency) {
        currencyCode = (row.currency as string).toUpperCase();
        if (ctx.currencies.size > 0 && !ctx.currencies.has(currencyCode)) {
          throw new RowError(`La moneda "${row.currency}" no está disponible`);
        }
      }

      let categoryId: string | undefined;
      const categoryName = row.category as string | undefined;
      if (categoryName) {
        const category = ctx.categories.get(matchKey(categoryName));
        if (category) categoryId = category.id;
        else notes.push(`Se creará la categoría "${categoryName}"`);
      }

      const itemType = row.item_type as ItemType | undefined;
      return {
        key: sku,
        existingId: existing?.id ?? null,
        notes,
        payload: {
          sku,
          name: row.name as string | undefined,
          description: row.description as string | undefined,
          itemType,
          categoryName,
          categoryId,
          unitId,
          taxRateId,
          cost: row.cost as number | undefined,
          price: row.price as number | undefined,
          currencyCode,
          isStockable:
            (row.is_stockable as boolean | undefined) ??
            (existing ? undefined : (itemType ?? 'product') === 'product'),
          status: row.status as ItemStatus | undefined,
        },
      };
    },

    apply: async (
      action: 'create' | 'update',
      plan: RowPlan<ItemPayload>,
      ctx: ItemsCtx,
      scope: TransferScope,
    ) => {
      const p = plan.payload;
      let categoryId = p.categoryId;
      if (p.categoryName && !categoryId) {
        // Otra fila pudo crearla antes en esta misma importación.
        const known = ctx.categories.get(matchKey(p.categoryName));
        if (known) {
          categoryId = known.id;
        } else {
          const created = await this.items.createCategory(scope.companyId, { name: p.categoryName });
          ctx.categories.set(matchKey(created.name), { id: created.id, name: created.name });
          categoryId = created.id;
        }
      }

      if (action === 'create') {
        const created = await this.items.createItem(scope.companyId, scope.actorId, {
          sku: p.sku,
          name: p.name!,
          description: p.description ?? null,
          itemType: p.itemType!,
          categoryId: categoryId ?? null,
          unitId: p.unitId!,
          taxRateId: p.taxRateId ?? null,
          cost: p.cost!,
          price: p.price!,
          currencyCode: p.currencyCode!,
          isStockable: p.isStockable ?? false,
          status: p.status,
        });
        ctx.bySku.set(matchKey(created.sku), created);
        return;
      }

      const input = Object.fromEntries(
        Object.entries({
          name: p.name,
          description: p.description,
          itemType: p.itemType,
          categoryId,
          unitId: p.unitId,
          taxRateId: p.taxRateId,
          cost: p.cost,
          price: p.price,
          currencyCode: p.currencyCode,
          isStockable: p.isStockable,
          status: p.status,
        }).filter(([, value]) => value !== undefined),
      );
      if (Object.keys(input).length === 0) {
        throw new RowError('La fila no trae cambios');
      }
      await this.items.updateItem(scope.companyId, scope.actorId, plan.existingId!, input);
    },
  };
}

function uniqueLabels<T extends { id: string }>(values: Iterable<T>, label: (value: T) => string): string[] {
  const seen = new Map<string, string>();
  for (const value of values) seen.set(value.id, label(value));
  return [...seen.values()];
}
