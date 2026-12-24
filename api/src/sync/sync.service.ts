import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, MoreThan, Repository } from 'typeorm';
import type { PermissionModule } from '../access/catalog.js';
import { assertCan, assertRecord, canSeePayment, canSeeRow, denied, visibleRows, type RecordTable } from '../access/policy.js';
import { AdjustmentsService } from '../adjustments/adjustments.service.js';
import { BanksService } from '../banks/banks.service.js';
import { runAt } from '../common/clock.js';
import { missingAsNull } from '../common/missing.js';
import { inOneTransaction } from '../common/one-transaction.js';
import { holdLock } from '../common/reference.js';
import { referenceCache } from '../common/tenant-cache.js';
import type { TradeView } from '../common/trade.engine.js';
import { assertPackage, EntitlementsService, type Entitlements } from '../entitlements/entitlements.service.js';
import type { PackageModule } from '../entitlements/modules.js';
import { ExpenseCategoriesService } from '../expense-categories/expense-categories.service.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { PeopleService } from '../people/people.service.js';
import { ProductsService } from '../products/products.service.js';
import { UnitsService } from '../products/units.service.js';
import { PurchasesService } from '../purchases/purchases.service.js';
import { ReturnsService } from '../returns/returns.service.js';
import { SalesService } from '../sales/sales.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { currentTenantId } from '../tenancy/context.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { TransfersService } from '../transfers/transfers.service.js';
import { WarehousesService } from '../warehouses/warehouses.service.js';
import type { SyncOperationDto, SyncPushDto } from './dto/sync.dto.js';
import { SyncChange } from './entities/sync-change.entity.js';
import { SyncIdMap } from './entities/sync-id-map.entity.js';
import { SyncOperation } from './entities/sync-operation.entity.js';
import { mergeEdit } from './merge.js';
import { shaped, type Shape } from './payload.js';

type Payload = Record<string, unknown>;

export type SyncResult = {
  operationId: string;
  /** `failed` is worth sending again. `conflict` needs a person, because sending it again gives the same answer. */
  status: 'synced' | 'failed' | 'conflict';
  serverId?: string | null;
  record?: unknown;
  /** The payments the change made, so the phone can replace the ones it guessed. */
  payments?: unknown[];
  message?: string | null;
  code?: string | null;
  details?: unknown;
};

const SYNC_RULES: Record<string, { module: PermissionModule; table?: RecordTable; package?: PackageModule }> = {
  product: { module: 'products', package: 'products' },
  warehouse: { module: 'setting' },
  person: { module: 'people', package: 'people' },
  sale: { module: 'sales', table: 'sales', package: 'sales' },
  purchase: { module: 'purchases', table: 'purchases', package: 'purchases' },
  stock_adjustment: { module: 'adjustment', table: 'adjustments', package: 'adjustment' },
  stock_withdrawal: { module: 'adjustment', table: 'adjustments', package: 'adjustment' },
  stock_transfer: { module: 'transfer', table: 'transfers', package: 'transfer' },
  sale_return: { module: 'sales-return', table: 'stock_returns', package: 'sales-return' },
  purchase_return: { module: 'purchase-return', table: 'stock_returns', package: 'purchase-return' },
  bank: { module: 'accounting', package: 'accounting' },
  settings: { module: 'setting' },
  expense: { module: 'expenses', table: 'expenses', package: 'expenses' },
  expense_category: { module: 'expenses', package: 'expenses' },
};

/** The most changes one request may carry. The phone sends the rest in its next request. */
const PUSH_LIMIT = 100;

/**
 * Numbers are given out when a row is written, and a row is seen when its transaction ends, so a lower
 * number can appear after a higher one. The cursor stays this far behind, and the phone reads the last
 * few seconds again.
 */
const SETTLE_SECONDS = 30;

const TRADE_FIELDS = ['partyId', 'warehouseId', 'discount', 'fulfillmentStatus', 'notes', 'date'] as const;
const PRODUCT_FIELDS = [
  'name',
  'genericName',
  'code',
  'unit',
  'purchaseUnit',
  'salesUnit',
  'discount',
  'orderTax',
  'taxType',
  'cost',
  'price',
  'category',
  'brand',
  'model',
  'barcodeSymbology',
  'featured',
  'hasCommission',
  'commissionType',
  'commissionValue',
  'note',
] as const;

/** Products, people, warehouses, units, banks and settings go to every phone, as their lists do on the web. */
function maySync(entityType: string, record: object) {
  if (entityType === 'payment') return canSeePayment(record as { source: string });
  const rule = SYNC_RULES[entityType];
  return !rule?.table || canSeeRow(rule.module, record);
}

function asId(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function asObject(value: unknown): Payload | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Payload) : null;
}

function pick(record: Payload, fields: readonly string[]) {
  return Object.fromEntries(fields.filter((field) => record[field] !== undefined).map((field) => [field, record[field]]));
}

@Injectable()
export class SyncService {
  constructor(
    @InjectRepository(SyncOperation) private readonly operations: Repository<SyncOperation>,
    @InjectRepository(SyncChange) private readonly changes: Repository<SyncChange>,
    @InjectRepository(SyncIdMap) private readonly maps: Repository<SyncIdMap>,
    private readonly dataSource: DataSource,
    private readonly products: ProductsService,
    private readonly warehouses: WarehousesService,
    private readonly people: PeopleService,
    private readonly sales: SalesService,
    private readonly purchases: PurchasesService,
    private readonly adjustments: AdjustmentsService,
    private readonly transfers: TransfersService,
    private readonly returns: ReturnsService,
    private readonly banks: BanksService,
    private readonly settings: SettingsService,
    private readonly units: UnitsService,
    private readonly transactions: TransactionsService,
    private readonly entitlements: EntitlementsService,
    private readonly expenses: ExpensesService,
    private readonly expenseCategories: ExpenseCategoriesService,
  ) {}

  async push(body: SyncPushDto) {
    const tenantId = this.requireTenant();
    const deviceId = asId(body.deviceId).trim() || 'unknown-device';
    const incoming = (Array.isArray(body.operations) ? body.operations : [])
      .filter((operation) => asObject(operation))
      .slice(0, PUSH_LIMIT);
    const entitlements = await this.entitlements.current();
    const results: SyncResult[] = [];
    for (const operation of incoming) {
      results.push(await this.applyOne(tenantId, deviceId, operation, entitlements));
    }
    return { results };
  }

  async pull(cursorRaw?: string, limitRaw?: string) {
    const tenantId = this.requireTenant();
    const limit = Math.min(Math.max(Number(limitRaw) || 200, 1), 500);
    const cursor = Number(cursorRaw);
    if (!cursorRaw || !Number.isFinite(cursor) || cursor <= 0) {
      // Taken before the records are read. A change made meanwhile is then sent again, never skipped.
      const settled = await this.settledCursor();
      const snapshot = await this.snapshot();
      return { cursor: String(settled), hasMore: false, changes: [], snapshot };
    }
    const rows = await this.changes.find({
      where: { tenantId, id: MoreThan(cursor) },
      order: { id: 'ASC' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    const last = Number(page[page.length - 1]?.id ?? cursor);
    return {
      cursor: String(hasMore ? last : Math.max(cursor, Math.min(last, await this.settledCursor()))),
      hasMore,
      changes: await this.readChanges(page),
    };
  }

  /** The newest change old enough that nothing with a lower number can still appear. */
  private async settledCursor() {
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `select id from sync_changes where "createdAt" < clock_timestamp() - make_interval(secs => $1) order by id desc limit 1`,
      [SETTLE_SECONDS],
    );
    return Number(rows[0]?.id ?? 0);
  }

  /** The records as they are now. One that changed several times is read and sent once, at its last place. */
  private async readChanges(page: SyncChange[]) {
    const latest = new Map<string, SyncChange>();
    for (const row of page) {
      const key = `${row.entityType}:${row.entityId}`;
      latest.delete(key);
      latest.set(key, row);
    }
    const rows = [...latest.values()];
    const wanted = new Map<string, string[]>();
    for (const row of rows) {
      if (row.operation === 'delete') continue;
      wanted.set(row.entityType, [...(wanted.get(row.entityType) ?? []), row.entityId]);
    }
    const loaded = new Map<string, object>();
    await Promise.all(
      [...wanted].map(async ([type, ids]) => {
        for (const record of await this.loadRecords(type, ids)) {
          loaded.set(`${type}:${type === 'settings' ? ids[0] : (record as { id: string }).id}`, record);
        }
      }),
    );
    return rows.map((row) => {
      const record = loaded.get(`${row.entityType}:${row.entityId}`);
      const { entityType, entityId } = row;
      // A record this person may not see is taken off the phone, in case it was visible before.
      if (!record || !maySync(entityType, record)) return { entityType, entityId, operation: 'delete' as const };
      return { entityType, entityId, operation: 'upsert' as const, record };
    });
  }

  private async applyOne(tenantId: string, deviceId: string, operation: SyncOperationDto, entitlements: Entitlements): Promise<SyncResult> {
    const operationId = asId(operation.idempotencyKey).trim() || asId(operation.id).trim();
    if (!operationId) {
      return { operationId: '', status: 'conflict', code: 'rejected', message: 'Each operation needs an idempotency key' };
    }
    try {
      // The change, the ids it created and this record of it are saved together. If the phone loses the
      // answer and sends the change again, it gets the first answer and nothing is saved twice.
      return await inOneTransaction(this.dataSource, async (runner) => {
        await holdLock(runner.manager, `sync:${tenantId}:${operationId}`);
        const existing = await this.operations.findOne({ where: { id: operationId, tenantId } });
        if (existing) return existing.result as SyncResult;
        const rule = SYNC_RULES[this.ruleName(operation)];
        assertPackage(entitlements, rule?.package ? [rule.package] : undefined);
        await this.authorize(tenantId, operation);
        const applied = await runAt(operation.madeAt, () => this.dispatch(tenantId, operation));
        const result: SyncResult = { operationId, status: 'synced', ...applied };
        await this.operations.save({
          id: operationId,
          tenantId,
          deviceId,
          entityType: asId(operation.entityType),
          entityId: asId(operation.entityId),
          status: 'synced',
          result: result as unknown as Record<string, unknown>,
          createdAt: new Date(),
        });
        return result;
      });
    } catch (error) {
      return this.refusal(operationId, error);
    } finally {
      // The lists kept in memory may have been read from work that was undone.
      referenceCache.invalidate();
    }
  }

  private refusal(operationId: string, error: unknown): SyncResult {
    const code = conflictCode(error);
    const message = error instanceof HttpException ? error.message : 'The server could not save this change. It will be sent again.';
    return {
      operationId,
      status: code ? 'conflict' : 'failed',
      message,
      code: code ?? 'sync_failed',
      details: error instanceof HttpException ? error.getResponse() : undefined,
    };
  }

  private ruleName(operation: SyncOperationDto) {
    const type = asId(operation.entityType);
    if (type !== 'payment') return type;
    return asObject(operation.payload)?.kind === 'purchase' ? 'purchase' : 'sale';
  }

  /** The phone queues changes offline, so each one gets the check its own route would have made. */
  private async authorize(tenantId: string, operation: SyncOperationDto) {
    const type = asId(operation.entityType);
    const payload = asObject(operation.payload) ?? {};
    if (type === 'payment') {
      const kind = payload.kind === 'purchase' ? 'purchase' : 'sale';
      const { module, table } = SYNC_RULES[kind];
      assertCan(module, 'edit');
      await assertRecord(this.dataSource, module, table!, await this.resolve(tenantId, kind, asId(payload.documentId)));
      return;
    }
    const rule = SYNC_RULES[type];
    if (!rule) throw denied();
    const operationType = asId(operation.operationType) || 'create';
    const action = operationType === 'delete' ? 'delete' : operationType === 'update' || type === 'settings' ? 'edit' : 'create';
    assertCan(rule.module, action);
    if (action !== 'create' && rule.table) {
      const id = await this.resolve(tenantId, type, asId(payload.id ?? operation.entityId));
      await assertRecord(this.dataSource, rule.module, rule.table, id);
    }
  }

  private async dispatch(tenantId: string, operation: SyncOperationDto): Promise<Omit<SyncResult, 'operationId' | 'status'>> {
    const type = asId(operation.entityType);
    const action = asId(operation.operationType) || 'create';
    const payload = asObject(operation.payload) ?? {};
    const clientId = asId(payload.clientId ?? operation.entityId);
    const kept = type === 'stock_withdrawal' ? 'stock_adjustment' : type;
    if (action === 'delete') {
      const serverId = await this.resolve(tenantId, kept, asId(payload.id ?? operation.entityId));
      // Someone else may have deleted it already, and then there is nothing left to do.
      await this.remove(kept, serverId).catch(missingAsNull);
      return { serverId, record: { deleted: true } };
    }
    if (action === 'update') {
      const id = await this.resolve(tenantId, kept, asId(payload.id ?? operation.entityId));
      return this.edit(tenantId, kept, id, payload);
    }
    if (type === 'payment') {
      const kind = payload.kind === 'purchase' ? 'purchase' : 'sale';
      const documentId = await this.resolve(tenantId, kind, asId(payload.documentId));
      const body = await shaped('payment', await this.withIds(tenantId, payload));
      const record = await (kind === 'purchase' ? this.purchases : this.sales).addPayment(documentId, body);
      return { serverId: documentId, record, payments: await this.transactions.ofDocument(kind, documentId) };
    }
    if (type === 'settings') {
      return this.edit(tenantId, type, tenantId, payload);
    }
    const record = await this.create(tenantId, kept, payload);
    await this.remember(tenantId, kept, clientId, record.id);
    const payments =
      kept === 'sale' || kept === 'purchase' || kept === 'expense' ? await this.transactions.ofDocument(kept, record.id) : undefined;
    return { serverId: record.id, record, payments };
  }

  private async create(tenantId: string, type: string, raw: Payload): Promise<{ id: string }> {
    const payload = await this.withIds(tenantId, raw);
    switch (type) {
      case 'product':
        return this.products.create(await shaped('product', textFields(payload)));
      case 'warehouse':
        return this.warehouses.create(await shaped('warehouse', payload));
      case 'person':
        return this.people.create(await shaped('person', payload));
      case 'sale':
        return this.sales.create(await shaped('sale', payload));
      case 'purchase':
        return this.purchases.create(await shaped('purchase', payload));
      case 'stock_adjustment':
        return this.adjustments.create(await shaped('stock_adjustment', payload));
      case 'stock_transfer':
        return this.transfers.create(await shaped('stock_transfer', payload));
      case 'sale_return':
      case 'purchase_return': {
        const kind = type === 'sale_return' ? 'sale' : 'purchase';
        const sourceId = await this.resolve(tenantId, kind, asId(raw.sourceId));
        return this.returns.create(kind, await shaped('return', { ...payload, sourceId }));
      }
      case 'bank':
        return this.banks.create(await shaped('bank', payload));
      case 'expense':
        return this.expenses.create(await shaped('expense', payload));
      case 'expense_category':
        return this.expenseCategories.create(await shaped('expense_category', payload));
      default:
        throw new BadRequestException(`Unsupported sync operation ${type}/create`);
    }
  }

  private async edit(tenantId: string, type: string, id: string, raw: Payload) {
    const mine = await this.withIds(tenantId, raw);
    const base = raw.force === true ? null : asObject(raw.base);
    const before = base ? await this.withIds(tenantId, base) : null;
    const merged = <S extends Shape>(shape: S, current: Payload) => {
      const sent = { ...current, ...mine };
      return shaped(shape, before ? mergeEdit(current, before, sent) : sent);
    };
    switch (type) {
      case 'product': {
        const current = pick(await this.products.findOne(id), PRODUCT_FIELDS);
        // The phone's form shows some of a product's details. The others keep their value.
        const sent = { ...current, ...pick(mine, PRODUCT_FIELDS) };
        const body = before ? mergeEdit(current, pick(before, PRODUCT_FIELDS), sent) : sent;
        // Alerts are kept per warehouse and are not on the phone's form.
        const record = await this.products.update(id, await shaped('product', textFields(body)));
        return { serverId: record.id, record };
      }
      case 'warehouse': {
        const current = (await this.warehouses.findAll()).find((row) => row.id === id);
        if (!current) throw new NotFoundException('Warehouse not found');
        const record = await this.warehouses.update(id, await merged('warehouse', current));
        return { serverId: record.id, record };
      }
      case 'person': {
        const record = await this.people.update(id, await merged('person', await this.people.findOne(id)));
        return { serverId: record.id, record };
      }
      case 'sale':
      case 'purchase': {
        const service = type === 'sale' ? this.sales : this.purchases;
        let body = mine;
        if (before) {
          const current = await service.findOne(id);
          const sent = tradeFields(mine);
          const joined = mergeEdit(tradeFields(current), tradeFields(before), sent);
          body = { ...mine, ...joined, lines: joined.lines === sent.lines ? mine.lines : current.lines };
        }
        const record = await service.update(id, await shaped('sale', body));
        return { serverId: record.id, record };
      }
      case 'settings': {
        const record = await this.settings.save(await merged('settings', await this.settings.get()));
        return { serverId: tenantId, record };
      }
      default:
        throw new BadRequestException(`Unsupported sync operation ${type}/update`);
    }
  }

  private async remove(type: string, id: string) {
    if (type === 'product') return this.products.remove(id);
    if (type === 'warehouse') return this.warehouses.remove(id);
    if (type === 'person') return this.people.remove(id);
    if (type === 'sale') return this.sales.remove(id);
    if (type === 'purchase') return this.purchases.remove(id);
    if (type === 'bank') return this.banks.remove(id);
    if (type === 'expense') return this.expenses.remove(id);
    throw new BadRequestException('This record cannot be deleted from the phone');
  }

  private async snapshot() {
    const [warehouses, products, people, units, banks, sales, purchases, payments, adjustments, transfers] = await Promise.all([
      this.warehouses.findAll(),
      this.products.listViews(),
      this.people.findAll(),
      this.units.findAll(),
      this.banks.findAll(),
      this.sales.findAll(),
      this.purchases.findAll(),
      this.transactions.findAll(),
      this.adjustments.findAll(),
      this.transfers.findAll(),
    ]);
    const [saleReturns, purchaseReturns, settings, entitlements, expenses, expenseCategories] = await Promise.all([
      this.returns.list('sale'),
      this.returns.list('purchase'),
      this.settings.get(),
      this.entitlements.current(),
      this.expenses.findAll(),
      this.expenseCategories.findAll(),
    ]);
    return {
      warehouses,
      products,
      people,
      units,
      banks,
      sales: visibleRows('sales', sales),
      purchases: visibleRows('purchases', purchases),
      payments: payments.filter(canSeePayment),
      adjustments: visibleRows('adjustment', adjustments),
      transfers: visibleRows('transfer', transfers),
      saleReturns: visibleRows('sales-return', saleReturns),
      purchaseReturns: visibleRows('purchase-return', purchaseReturns),
      expenses: visibleRows('expenses', expenses),
      expenseCategories,
      settings,
      entitlements,
    };
  }

  private async loadRecords(type: string, ids: string[]): Promise<object[]> {
    const listed = async (rows: Promise<Array<{ id: string }>>) => (await rows).filter((row) => ids.includes(row.id));
    switch (type) {
      case 'product':
        return this.products.findSome(ids);
      case 'warehouse':
        return listed(this.warehouses.findAll());
      case 'person':
        return this.people.findSome(ids);
      case 'unit':
        return listed(this.units.findAll());
      case 'bank':
        return listed(this.banks.findAll());
      case 'sale':
        return this.sales.findSome(ids);
      case 'purchase':
        return this.purchases.findSome(ids);
      case 'payment':
        return this.transactions.findSome(ids);
      case 'stock_adjustment':
        return this.adjustments.findSome(ids);
      case 'stock_transfer':
        return this.transfers.findSome(ids);
      case 'sale_return':
        return this.returns.findSome('sale', ids);
      case 'purchase_return':
        return this.returns.findSome('purchase', ids);
      case 'expense':
        return this.expenses.findSome(ids);
      case 'expense_category':
        return listed(this.expenseCategories.findAll());
      case 'settings':
        return [await this.settings.get()];
      default:
        return [];
    }
  }

  /** Swaps the ids the phone made up offline for the ones the server gave those records. */
  private async withIds(tenantId: string, payload: Payload): Promise<Payload> {
    const next = { ...payload };
    const swap = async (field: string, type: string) => {
      const value = asId(payload[field]);
      if (value) next[field] = await this.resolve(tenantId, type, value);
    };
    await swap('partyId', 'person');
    await swap('receiverId', 'person');
    await swap('defaultCustomerId', 'person');
    await swap('warehouseId', 'warehouse');
    await swap('fromWarehouseId', 'warehouse');
    await swap('toWarehouseId', 'warehouse');
    await swap('defaultWarehouseId', 'warehouse');
    await swap('bankId', 'bank');
    await swap('categoryId', 'expense_category');
    if (Array.isArray(payload.warehouseIds)) {
      next.warehouseIds = [];
      for (const id of payload.warehouseIds) (next.warehouseIds as string[]).push(await this.resolve(tenantId, 'warehouse', asId(id)));
    }
    for (const [list, field, type] of [
      ['lines', 'productId', 'product'],
      ['payments', 'bankId', 'bank'],
    ] as const) {
      if (!Array.isArray(payload[list])) continue;
      const rows: Payload[] = [];
      for (const row of payload[list]) {
        const item = asObject(row);
        if (!item) continue;
        const id = asId(item[field]);
        rows.push(id ? { ...item, [field]: await this.resolve(tenantId, type, id) } : item);
      }
      next[list] = rows;
    }
    return next;
  }

  private async remember(tenantId: string, entityType: string, clientId: string, serverId: string) {
    if (!clientId) return;
    const existing = await this.maps.findOne({ where: { tenantId, entityType, clientId } });
    if (existing) {
      existing.serverId = serverId;
      await this.maps.save(existing);
      return;
    }
    await this.maps.save({ id: randomUUID(), tenantId, entityType, clientId, serverId });
  }

  private async resolve(tenantId: string, entityType: string, id: string) {
    if (!id) return id;
    const mapped = await this.maps.findOne({ where: { tenantId, entityType, clientId: id } });
    return mapped?.serverId ?? id;
  }

  private requireTenant() {
    const tenantId = currentTenantId();
    if (!tenantId) throw new BadRequestException('This request is not tied to a stock.');
    return tenantId;
  }
}

/** Why sending the change again cannot help, or null when it might. */
export function conflictCode(error: unknown) {
  if (!(error instanceof HttpException)) return null;
  const status = error.getStatus();
  if (status >= 500 || status === 401 || status === 408 || status === 429) return null;
  if (error instanceof ForbiddenException) return 'not_allowed';
  if (error instanceof ConflictException) {
    const response = error.getResponse();
    return typeof response === 'object' && (response as { code?: string }).code === 'edit_conflict' ? 'edit_conflict' : 'conflict';
  }
  if (error instanceof NotFoundException) return 'missing';
  if (/enough stock|already exists|already paid|already decided|already has a return/i.test(error.message)) return 'stock_conflict';
  return 'rejected';
}

/** The parts of a sale or purchase an edit can change. Details a line leaves out count as their defaults. */
function tradeFields(record: TradeView | Payload) {
  const lines = Array.isArray(record.lines) ? record.lines : [];
  return {
    ...pick(record as Payload, TRADE_FIELDS),
    lines: lines.map((line: Payload) => ({
      productId: line.productId,
      qty: line.qty,
      unitPrice: line.unitPrice,
      discount: line.discount ?? 0,
      tax: line.tax ?? 0,
      taxType: line.taxType ?? 'exclusive',
    })),
  };
}

/** A product arrives from the web as a form, where every value is text. */
function textFields(payload: Payload) {
  return Object.fromEntries(
    Object.entries(payload)
      .filter(([, value]) => value !== undefined && value !== null && typeof value !== 'object')
      .map(([field, value]) => [field, String(value)]),
  );
}
