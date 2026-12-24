import { currentTenantId } from '../tenancy/context.js';

type Entry<T> = { value: T; expiresAt: number };

/**
 * Tiny tenant-scoped TTL cache for hot reference reads (warehouses, units, …).
 * Invalidated explicitly after writes. Safe for a single Nest process.
 */
export class TenantCache {
  private readonly store = new Map<string, Entry<unknown>>();

  constructor(private readonly ttlMs: number) {}

  get<T>(key: string): T | undefined {
    const tenantId = currentTenantId() ?? '_';
    const entry = this.store.get(`${tenantId}:${key}`);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(`${tenantId}:${key}`);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T) {
    const tenantId = currentTenantId() ?? '_';
    this.store.set(`${tenantId}:${key}`, { value, expiresAt: Date.now() + this.ttlMs });
  }

  invalidate(key?: string) {
    const tenantId = currentTenantId() ?? '_';
    if (!key) {
      for (const stored of this.store.keys()) {
        if (stored.startsWith(`${tenantId}:`)) this.store.delete(stored);
      }
      return;
    }
    this.store.delete(`${tenantId}:${key}`);
  }
}

export const referenceCache = new TenantCache(60_000);
