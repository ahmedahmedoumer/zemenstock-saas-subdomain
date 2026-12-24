import { AsyncLocalStorage } from 'node:async_hooks';

const tenants = new AsyncLocalStorage<string | null>();

export function runWithTenant<T>(tenantId: string | null, work: () => T) {
  return tenants.run(tenantId, work);
}

export function currentTenantId() {
  const value = tenants.getStore();
  return value?.trim() ? value.trim() : null;
}

export function insideTenantContext() {
  return tenants.getStore() !== undefined;
}
