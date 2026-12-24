import { AsyncLocalStorage } from 'node:async_hooks';
import type { PermissionMap } from './catalog.js';

export type StaffAccess = {
  /** The stock's owner. Permissions and warehouse assignments do not limit them. */
  owner: boolean;
  userId: string;
  /** The People record behind this login. */
  personId: string | null;
  permissions: PermissionMap;
  allWarehouses: boolean;
  warehouseIds: string[];
};

const store = new AsyncLocalStorage<StaffAccess | null>();

export function runWithAccess<T>(access: StaffAccess | null, work: () => T) {
  return store.run(access, work);
}

/** Null for work that no signed-in person started, such as the public shop or a start-up job. */
export function currentAccess() {
  return store.getStore() ?? null;
}

/** The access to check against, or null when nothing limits this request. */
export function limitedAccess() {
  const access = currentAccess();
  return access && !access.owner ? access : null;
}
