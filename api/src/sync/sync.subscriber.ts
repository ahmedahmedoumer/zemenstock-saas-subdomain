import { EntitySubscriberInterface, EventSubscriber, InsertEvent, RemoveEvent, UpdateEvent } from 'typeorm';
import { currentTenantId } from '../tenancy/context.js';
import { SyncChange } from './entities/sync-change.entity.js';

const TRACKED: Record<string, string> = {
  Product: 'product',
  Stock: 'stock',
  Warehouse: 'warehouse',
  Person: 'person',
  Unit: 'unit',
  Bank: 'bank',
  Sale: 'sale',
  Purchase: 'purchase',
  Transaction: 'payment',
  Adjustment: 'stock_adjustment',
  Transfer: 'stock_transfer',
  StockReturn: 'sale_return',
  CompanySetting: 'settings',
};

@EventSubscriber()
export class SyncChangeSubscriber implements EntitySubscriberInterface {
  async afterInsert(event: InsertEvent<Record<string, unknown>>) {
    await this.record(event.manager, event.metadata.name, event.entity, 'upsert');
  }

  async afterUpdate(event: UpdateEvent<Record<string, unknown>>) {
    await this.record(event.manager, event.metadata.name, event.entity ?? event.databaseEntity, 'upsert');
  }

  async afterRemove(event: RemoveEvent<Record<string, unknown>>) {
    await this.record(event.manager, event.metadata.name, event.entity ?? event.databaseEntity, 'delete');
  }

  private async record(
    manager: InsertEvent<Record<string, unknown>>['manager'],
    name: string,
    entity: Record<string, unknown> | undefined,
    operation: 'upsert' | 'delete',
  ) {
    const entityType = TRACKED[name];
    if (!entityType || !entity) return;
    const tenantId = (typeof entity.tenantId === 'string' && entity.tenantId) || currentTenantId();
    let type = entityType;
    let entityId = String(entity.id ?? entity.tenantId ?? '');
    if (name === 'Stock') {
      entityId = String(entity.productId ?? '');
      type = 'product';
    }
    if (!entityId) return;
    if (name === 'StockReturn' && entity.kind === 'purchase') type = 'purchase_return';
    await manager.save(SyncChange, {
      tenantId,
      entityType: type,
      entityId,
      operation,
      createdAt: new Date(),
    });
  }
}
