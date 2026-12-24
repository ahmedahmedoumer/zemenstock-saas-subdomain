import { SetMetadata } from '@nestjs/common';
import type { PermissionModule } from './catalog.js';
import type { AccessAction, RecordTable } from './policy.js';

export const PERMISSION_RULE = 'access:permission';

export type PermissionRule =
  | { everyone: 'members' | 'staff' }
  | {
      everyone?: undefined;
      /** The request passes when the role has the action in any one of these. */
      modules: PermissionModule[];
      /** Left out, it follows the method: GET opens, POST creates, PUT and PATCH edit, DELETE deletes. */
      actions?: AccessAction[];
      /**
       * GET is open to all staff. With `record`, that covers lists only, and the handler must
       * filter them with `visibleRows`.
       */
      readable?: boolean;
      /** The table behind `:id`. The record must be one this person can see. */
      record?: RecordTable;
      /** Checks only the record's warehouse, not who made it. */
      warehouseOnly?: boolean;
    };

type Options = {
  action?: AccessAction | AccessAction[];
  readable?: boolean;
  record?: RecordTable;
  warehouseOnly?: boolean;
};

/**
 * Ties a controller or a handler to the role permission that unlocks it.
 * A rule on a handler replaces the rule on its controller.
 */
export function RequiresPermission(modules: PermissionModule | PermissionModule[], options: Options = {}) {
  const { action, ...rest } = options;
  const rule: PermissionRule = {
    ...rest,
    modules: Array.isArray(modules) ? modules : [modules],
    ...(action ? { actions: Array.isArray(action) ? action : [action] } : {}),
  };
  return SetMetadata(PERMISSION_RULE, rule);
}

/** Anyone on the stock's staff list may call this, whatever their role. */
export const AnyStaff = () => SetMetadata(PERMISSION_RULE, { everyone: 'staff' } satisfies PermissionRule);

/** Any login that belongs to the stock may call this, even one that is not on its staff list. */
export const AnyMember = () => SetMetadata(PERMISSION_RULE, { everyone: 'members' } satisfies PermissionRule);
