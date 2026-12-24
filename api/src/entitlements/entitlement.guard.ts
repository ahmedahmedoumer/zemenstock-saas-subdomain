import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { currentTenantId } from '../tenancy/context.js';
import { ALLOW_EXPIRED, REQUIRES_MODULE, type ModuleRule } from './entitlement.decorators.js';
import { assertPackage, EntitlementsService } from './entitlements.service.js';

/**
 * Runs on every route. It turns a stock away once its package has expired, and
 * turns away routes whose module the package does not include.
 */
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlements: EntitlementsService,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    if (!currentTenantId()) return true;
    const targets = [context.getHandler(), context.getClass()];
    const allowExpired = Boolean(this.reflector.getAllAndOverride<boolean>(ALLOW_EXPIRED, targets));
    const rule = this.reflector.getAllAndOverride<ModuleRule | undefined>(REQUIRES_MODULE, targets);
    const method = context.switchToHttp().getRequest<Request>().method;
    const reading = Boolean(rule?.readable) && method === 'GET';
    assertPackage(await this.entitlements.current(), reading ? undefined : rule?.modules, { allowExpired });
    return true;
  }
}
