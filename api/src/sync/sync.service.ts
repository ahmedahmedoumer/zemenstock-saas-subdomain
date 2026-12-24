import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { assertCan, assertRecord, canSeePayment, canSeeRow, denied, visibleRows, type RecordTable } from '../access/policy.js';
import type { PermissionModule } from '../access/catalog.js';
import { AdjustmentsService } from '../adjustments/adjustments.service.js';
import { BanksService } from '../banks/banks.service.js';
import { PeopleService } from '../people/people.service.js';
import { ProductsService } from '../products/products.service.js';
import { PurchasesService } from '../purchases/purchases.service.js';
import { ReturnsService } from '../returns/returns.service.js';
import { SalesService } from '../sales/sales.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { TransfersService } from '../transfers/transfers.service.js';
import { WarehousesService } from '../warehouses/warehouses.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { currentTenantId } from '../tenancy/context.js';
import { SyncChange } from './entities/sync-change.entity.js';
import { SyncIdMap } from './entities/sync-id-map.entity.js';
import { SyncOperation } from './entities/sync-operation.entity.js';
import type { SyncOperationDto, SyncPushDto } from './dto/sync.dto.js';
import { UnitsService } from '../products/units.service.js';
import { Stock } from '../products/entities/stock.entity.js';

export type SyncResult = {
  operationId: string;
  status: 'synced' | 'failed' | 'conflict';
  serverId?: string | null;
  record?: unknown;
  message?: string | null;
  code?: string | null;
  details?: unknown;
};

const SYNC_RULES: Record<string, { module: PermissionModule; table?: RecordTable }> = {
  product: { module: 'products' },
  warehouse: { module: 'setting' },
  person: { module: 'people' },
  sale: { module: 'sales', table: 'sales' },
  purchase: { module: 'purchases', table: 'purchases' },
  stock_adjustment: { module: 'adjustment', table: 'adjustments' },
  stock_withdrawal: { module: 'adjustment', table: 'adjustments' },
  stock_transfer: { module: 'transfer', table: 'transfers' },
  sale_return: { module: 'sales-return', table: 'stock_returns' },
  purchase_return: { module: 'purchase-return', table: 'stock_returns' },
  bank: { module: 'accounting' },
  settings: { module: 'setting' },
};

/** Products, people, warehouses, units, banks and settings go to every phone, as their lists do on the web. */
function maySync(entityType: string, record: object) {
  if (entityType === 'payment') return canSeePayment(record as { source: string });
  const rule = SYNC_RULES[entityType];
  return !rule?.table || canSeeRow(rule.module, record);
}

function asId(value: unknown) {
  return typeof value === 'string' ? value : '';
}

@Injectable()
export class SyncService {
  constructor(
    @InjectRepository(SyncOperation) private readonly operations: Repository<SyncOperation>,
    @InjectRepository(SyncChange) private readonly changes: Repository<SyncChange>,
    @InjectRepository(SyncIdMap) private readonly maps: Repository<SyncIdMap>,
    @InjectRepository(Stock) private readonly stocks: Repository<Stock>,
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
  ) {}

  async push(body: SyncPushDto) {
    const tenantId = this.requireTenant();
    const deviceId = body.deviceId?.trim() || 'unknown-device';
    const incoming = Array.isArray(body.operations) ? body.operations : [];
    const results: SyncResult[] = [];
    for (const operation of incoming) {
      results.push(await this.applyOne(tenantId, deviceId, operation));
    }
    return { results };
  }

  async pull(cursorRaw?: string, limitRaw?: string) {
    const tenantId = this.requireTenant();
    const limit = Math.min(Math.max(Number(limitRaw) || 200, 1), 500);
    const cursor = Number(cursorRaw);
    if (!cursorRaw || !Number.isFinite(cursor) || cursor <= 0) {
      const snapshot = await this.snapshot();
      const latest = await this.changes.find({ where: { tenantId }, order: { id: 'DESC' }, take: 1 });
      return { cursor: String(latest[0]?.id ?? 0), hasMore: false, changes: [], snapshot };
    }
    const rows = await this.changes.find({
      where: { tenantId, id: MoreThan(cursor) },
      order: { id: 'ASC' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const changes = [];
    for (const row of page) {
      if (row.operation === 'delete') {
        changes.push({ entityType: row.entityType, entityId: row.entityId, operation: 'delete' as const });
        continue;
      }
      const record = await this.loadRecord(row.entityType, row.entityId);
      // A record this person may not see is taken off the phone, in case it was visible before.
      if (!record || !maySync(row.entityType, record)) {
        changes.push({ entityType: row.entityType, entityId: row.entityId, operation: 'delete' as const });
      } else {
        changes.push({ entityType: row.entityType, entityId: row.entityId, operation: 'upsert' as const, record });
      }
    }
    const last = page[page.length - 1];
    return {
      cursor: String(last?.id ?? cursor),
      hasMore: rows.length > limit,
      changes,
    };
  }

  private async applyOne(tenantId: string, deviceId: string, operation: SyncOperationDto): Promise<SyncResult> {
    const operationId = operation.idempotencyKey?.trim() || operation.id?.trim();
    if (!operationId) {
      return { operationId: operation.id ?? '', status: 'failed', message: 'Each operation needs an idempotency key' };
    }
    const existing = await this.operations.findOne({ where: { id: operationId, tenantId } });
    if (existing) {
      return existing.result as SyncResult;
    }
    try {
      await this.authorize(tenantId, operation);
      const applied = await this.dispatch(tenantId, operation);
      const result: SyncResult = { operationId, status: 'synced', ...applied };
      await this.operations.save({
        id: operationId,
        tenantId,
        deviceId,
        entityType: operation.entityType ?? '',
        entityId: operation.entityId ?? '',
        status: 'synced',
        result: result as unknown as Record<string, unknown>,
        createdAt: new Date(),
      });
      return result;
    } catch (error) {
      const conflict = this.asConflict(error);
      const result: SyncResult = {
        operationId,
        status: conflict ? 'conflict' : 'failed',
        message: error instanceof Error ? error.message : 'Synchronization failed',
        code: conflict ? conflict : error instanceof HttpException ? String(error.getStatus()) : 'sync_failed',
        details: error instanceof HttpException ? error.getResponse() : undefined,
      };
      return result;
    }
  }

  /** The phone queues changes offline, so each one gets the check its own route would have made. */
  private async authorize(tenantId: string, operation: SyncOperationDto) {
    const type = operation.entityType ?? '';
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (type === 'payment') {
      const kind = payload.kind === 'purchase' ? 'purchase' : 'sale';
      const { module, table } = SYNC_RULES[kind];
      assertCan(module, 'edit');
      await assertRecord(this.dataSource, module, table!, await this.resolve(tenantId, kind, asId(payload.documentId)));
      return;
    }
    const rule = SYNC_RULES[type];
    if (!rule) throw denied();
    const operationType = operation.operationType ?? 'create';
    const action = operationType === 'delete' ? 'delete' : operationType === 'update' || type === 'settings' ? 'edit' : 'create';
    assertCan(rule.module, action);
    if (action !== 'create' && rule.table) {
      const id = await this.resolve(tenantId, type, asId(payload.id ?? operation.entityId));
      await assertRecord(this.dataSource, rule.module, rule.table, id);
    }
  }

  private async dispatch(tenantId: string, operation: SyncOperationDto) {
    const type = operation.entityType ?? '';
    const action = operation.operationType ?? 'create';
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const clientId = String(payload.clientId ?? operation.entityId ?? '');
    if (action === 'delete') {
      const serverId = await this.resolve(tenantId, type, String(payload.id ?? operation.entityId ?? ''));
      await this.remove(type, serverId);
      return { serverId, record: { deleted: true } };
    }
    if (type === 'product' && action === 'create') {
      const form = this.productForm(payload);
      if (form.warehouseId) form.warehouseId = await this.resolve(tenantId, 'warehouse', form.warehouseId);
      const record = await this.products.create(form);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'product' && action === 'update') {
      const id = await this.resolve(tenantId, type, String(payload.id ?? operation.entityId ?? ''));
      const form = this.productForm(payload);
      if (form.warehouseId) form.warehouseId = await this.resolve(tenantId, 'warehouse', form.warehouseId);
      const record = await this.products.update(id, form);
      return { serverId: record.id, record };
    }
    if (type === 'warehouse' && action === 'create') {
      const record = await this.warehouses.create(payload as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'warehouse' && action === 'update') {
      const id = await this.resolve(tenantId, type, String(payload.id ?? ''));
      const record = await this.warehouses.update(id, payload as never);
      return { serverId: record.id, record };
    }
    if (type === 'person' && action === 'create') {
      const record = await this.people.create(payload as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'person' && action === 'update') {
      const id = await this.resolve(tenantId, type, String(payload.id ?? ''));
      const record = await this.people.update(id, payload as never);
      return { serverId: record.id, record };
    }
    if (type === 'sale' && (action === 'create' || action === 'transaction')) {
      const record = await this.sales.create(await this.tradePayload(tenantId, payload));
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'sale' && action === 'update') {
      const id = await this.resolve(tenantId, type, String(payload.id ?? ''));
      const record = await this.sales.update(id, await this.tradePayload(tenantId, payload));
      return { serverId: record.id, record };
    }
    if (type === 'purchase' && (action === 'create' || action === 'transaction')) {
      const record = await this.purchases.create(await this.tradePayload(tenantId, payload));
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'purchase' && action === 'update') {
      const id = await this.resolve(tenantId, type, String(payload.id ?? ''));
      const record = await this.purchases.update(id, await this.tradePayload(tenantId, payload));
      return { serverId: record.id, record };
    }
    if (type === 'payment') {
      const kind = payload.kind === 'purchase' ? 'purchase' : 'sale';
      const documentId = await this.resolve(tenantId, kind, String(payload.documentId ?? ''));
      const record =
        kind === 'purchase'
          ? await this.purchases.addPayment(documentId, payload as never)
          : await this.sales.addPayment(documentId, payload as never);
      return { serverId: documentId, record };
    }
    if (type === 'stock_adjustment' || type === 'stock_withdrawal') {
      const record = await this.adjustments.create((await this.stockDocumentPayload(tenantId, payload)) as never);
      await this.remember(tenantId, 'stock_adjustment', clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'stock_transfer') {
      const record = await this.transfers.create((await this.transferPayload(tenantId, payload)) as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'sale_return') {
      const sourceId = await this.resolve(tenantId, 'sale', String(payload.sourceId ?? ''));
      const record = await this.returns.create('sale', { ...payload, sourceId } as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'purchase_return') {
      const sourceId = await this.resolve(tenantId, 'purchase', String(payload.sourceId ?? ''));
      const record = await this.returns.create('purchase', { ...payload, sourceId } as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'bank' && action === 'create') {
      const record = await this.banks.create(payload as never);
      await this.remember(tenantId, type, clientId, record.id);
      return { serverId: record.id, record };
    }
    if (type === 'settings') {
      const record = await this.settings.save(payload as never);
      return { serverId: tenantId, record };
    }
    throw new BadRequestException(`Unsupported sync operation ${type}/${action}`);
  }

  private async remove(type: string, id: string) {
    if (type === 'product') return this.products.remove(id);
    if (type === 'warehouse') return this.warehouses.remove(id);
    if (type === 'person') return this.people.remove(id);
    if (type === 'sale') return this.sales.remove(id);
    if (type === 'purchase') return this.purchases.remove(id);
    if (type === 'bank') return this.banks.remove(id);
    throw new BadRequestException('This record cannot be deleted from the phone');
  }

  private async snapshot() {
    const [warehouses, products, people, units, banks, sales, purchases, payments, adjustments, transfers, saleReturns, purchaseReturns, settings, entitlements] =
      await Promise.all([
        this.warehouses.findAll(),
        this.products.findAll(),
        this.people.findAll(),
        this.units.findAll(),
        this.banks.findAll(),
        this.sales.findAll(),
        this.purchases.findAll(),
        this.transactions.findAll(),
        this.adjustments.findAll(),
        this.transfers.findAll(),
        this.returns.list('sale'),
        this.returns.list('purchase'),
        this.settings.get(),
        this.entitlements.current(),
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
      settings,
      entitlements,
    };
  }

  private async loadRecord(entityType: string, entityId: string) {
    try {
      if (entityType === 'product') return this.products.findOne(entityId);
      if (entityType === 'stock') {
        const stock = await this.stocks.findOne({ where: { id: entityId } });
        if (!stock) return this.products.findOne(entityId);
        return this.products.findOne(stock.productId);
      }
      if (entityType === 'warehouse') return (await this.warehouses.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'person') return (await this.people.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'unit') return (await this.units.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'bank') return (await this.banks.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'sale') return this.sales.findOne(entityId);
      if (entityType === 'purchase') return this.purchases.findOne(entityId);
      if (entityType === 'payment') return (await this.transactions.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'stock_adjustment') return this.adjustments.findOne(entityId);
      if (entityType === 'stock_transfer') return (await this.transfers.findAll()).find((row) => row.id === entityId) ?? null;
      if (entityType === 'sale_return') return this.returns.one('sale', entityId);
      if (entityType === 'purchase_return') return this.returns.one('purchase', entityId);
      if (entityType === 'settings') return this.settings.get();
      return null;
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      if (error instanceof HttpException && error.getStatus() === 404) return null;
      throw error;
    }
  }

  private async tradePayload(tenantId: string, payload: Record<string, unknown>) {
    const lines = Array.isArray(payload.lines) ? (payload.lines as Record<string, unknown>[]) : [];
    return {
      ...payload,
      partyId: await this.resolve(tenantId, 'person', String(payload.partyId ?? '')),
      warehouseId: await this.resolve(tenantId, 'warehouse', String(payload.warehouseId ?? '')),
      bankId: payload.bankId ? await this.resolve(tenantId, 'bank', String(payload.bankId)) : (payload.bankId as string | null | undefined),
      lines: await Promise.all(
        lines.map(async (line) => ({
          ...line,
          productId: await this.resolve(tenantId, 'product', String(line.productId ?? '')),
        })),
      ),
    };
  }

  private async stockDocumentPayload(tenantId: string, payload: Record<string, unknown>) {
    const lines = Array.isArray(payload.lines) ? (payload.lines as Record<string, unknown>[]) : [];
    return {
      ...payload,
      warehouseId: await this.resolve(tenantId, 'warehouse', String(payload.warehouseId ?? '')),
      lines: await Promise.all(
        lines.map(async (line) => ({
          ...line,
          productId: await this.resolve(tenantId, 'product', String(line.productId ?? '')),
        })),
      ),
    };
  }

  private async transferPayload(tenantId: string, payload: Record<string, unknown>) {
    const lines = Array.isArray(payload.lines) ? (payload.lines as Record<string, unknown>[]) : [];
    return {
      ...payload,
      fromWarehouseId: await this.resolve(tenantId, 'warehouse', String(payload.fromWarehouseId ?? '')),
      toWarehouseId: await this.resolve(tenantId, 'warehouse', String(payload.toWarehouseId ?? '')),
      receiverId: await this.resolve(tenantId, 'person', String(payload.receiverId ?? '')),
      lines: await Promise.all(
        lines.map(async (line) => ({
          ...line,
          productId: await this.resolve(tenantId, 'product', String(line.productId ?? '')),
        })),
      ),
    };
  }

  private productForm(payload: Record<string, unknown>) {
    const text = (value: unknown) => (value == null ? undefined : String(value));
    return {
      name: text(payload.name),
      code: text(payload.code),
      unit: text(payload.unit),
      purchaseUnit: text(payload.purchaseUnit),
      salesUnit: text(payload.salesUnit),
      discount: text(payload.discount),
      orderTax: text(payload.orderTax),
      taxType: text(payload.taxType),
      cost: text(payload.cost),
      price: text(payload.price),
      warehouseId: text(payload.warehouseId),
      initialQty: text(payload.initialQty),
      category: text(payload.category),
      brand: text(payload.brand),
    };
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

  private asConflict(error: unknown) {
    const message = error instanceof Error ? error.message : '';
    // Trying again cannot help, so the phone should show it instead of retrying.
    if (error instanceof ForbiddenException) return 'not_allowed';
    if (/enough stock|already exists|already paid|already decided|already has a return/i.test(message)) return 'stock_conflict';
    if (error instanceof ConflictException) return 'conflict';
    return null;
  }

  private requireTenant() {
    const tenantId = currentTenantId();
    if (!tenantId) throw new BadRequestException('This request is not tied to a stock.');
    return tenantId;
  }
}
