import { SetMetadata } from '@nestjs/common';
import type { PackageModule } from './modules.js';

export const REQUIRES_MODULE = 'entitlements:module';
export const ALLOW_EXPIRED = 'entitlements:allow-expired';

export type ModuleRule = {
  /** The request passes when the package includes any one of these. */
  modules: PackageModule[];
  /**
   * GET stays open when the module is off, and only changes are refused. Reports, payments and
   * returns read records that belong to other modules, so every record module is readable;
   * the storefront is not, because nothing else reads it.
   */
  readable: boolean;
};

/**
 * Ties a controller or a handler to the package modules that unlock it.
 * A rule on a handler replaces the rule on its controller.
 */
export function RequiresModule(modules: PackageModule | PackageModule[], options: { readable?: boolean } = {}) {
  const rule: ModuleRule = { modules: Array.isArray(modules) ? modules : [modules], readable: options.readable === true };
  return SetMetadata(REQUIRES_MODULE, rule);
}

/** Keeps a route reachable after the package has expired. */
export const AllowExpired = () => SetMetadata(ALLOW_EXPIRED, true);
