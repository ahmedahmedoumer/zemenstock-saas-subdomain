import type { EntitySubscriberInterface, InsertEvent, UpdateEvent } from 'typeorm';
import { currentTenantId, insideTenantContext } from './context.js';

function pinTenant(metadata: { columns: Array<{ propertyName: string }> }, entity: object | undefined) {
  const column = metadata.columns.find((item) => item.propertyName === 'tenantId');
  if (!column || !entity || !insideTenantContext()) return;
  const tenantId = currentTenantId();
  if (!tenantId) throw new Error('This request is not tied to a stock.');
  (entity as { tenantId?: string | null }).tenantId = tenantId;
}

export class TenantSubscriber implements EntitySubscriberInterface {
  beforeInsert(event: InsertEvent<object>) {
    pinTenant(event.metadata, event.entity);
  }

  beforeUpdate(event: UpdateEvent<object>) {
    pinTenant(event.metadata, event.entity);
  }
}
