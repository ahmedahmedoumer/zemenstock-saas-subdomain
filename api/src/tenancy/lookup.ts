import type { DataSource } from 'typeorm';

type Found = { id: string; status: string };

const LIFETIME = 15_000;
const LIMIT = 5_000;
const known = new WeakMap<DataSource, Map<string, { tenant: Found; until: number }>>();

/**
 * The stock behind an address. Every request asks this, so the answer is kept for a few seconds. An
 * address that does not exist is never kept, so a new stock works from its first request.
 */
export async function findTenant(dataSource: DataSource, slug: string): Promise<Found | null> {
  let cache = known.get(dataSource);
  if (!cache) known.set(dataSource, (cache = new Map()));
  const entry = cache.get(slug);
  if (entry && entry.until > Date.now()) return entry.tenant;
  const rows: Found[] = await dataSource.query('select id, status from tenants where slug = $1 limit 1', [slug]);
  const tenant = rows[0];
  if (!tenant || tenant.status !== 'active') {
    cache.delete(slug);
    return tenant ?? null;
  }
  if (cache.size >= LIMIT) cache.clear();
  cache.set(slug, { tenant, until: Date.now() + LIFETIME });
  return tenant;
}

export function forgetTenant(dataSource: DataSource, slug: string) {
  known.get(dataSource)?.delete(slug);
}
