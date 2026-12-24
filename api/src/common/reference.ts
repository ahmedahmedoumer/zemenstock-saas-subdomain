import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { currentTenantId } from '../tenancy/context.js';

/** The number a new document would get, worked out by the database instead of loading every document. */
export async function nextReference<D extends ObjectLiteral>(manager: EntityManager, documents: EntityTarget<D>, prefix: string) {
  const row = await manager
    .createQueryBuilder(documents, 'document')
    .select(`MAX(CAST(SUBSTRING(document.reference FROM '^${prefix}_([0-9]{1,15})$') AS BIGINT))`, 'highest')
    .getRawOne<{ highest: string | null }>();
  return `${prefix}_${String(Number(row?.highest ?? 0) + 1).padStart(4, '0')}`;
}

/**
 * The next number, held until the transaction ends. Two phones saving at the same moment used to be
 * given the same number, and the second save failed.
 */
export async function takeReference<D extends ObjectLiteral>(manager: EntityManager, documents: EntityTarget<D>, prefix: string) {
  await holdLock(manager, `reference:${prefix}:${currentTenantId() ?? ''}`);
  return nextReference(manager, documents, prefix);
}

/** Waits for anyone else holding the same key. The lock goes when the transaction ends. */
export async function holdLock(manager: EntityManager, key: string) {
  await manager.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
}
