import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { currentTenantId } from '../tenancy/context.js';
import { ALLOW_EXPIRED, REQUIRES_MODULE, type ModuleRule } from './entitlement.decorators.js';
import { EntitlementsService } from './entitlements.service.js';
import { moduleLabel } from './modules.js';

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
    const entitlements = await this.entitlements.current();
    if (!entitlements.restricted) return true;

    if (entitlements.expired && !this.reflector.getAllAndOverride<boolean>(ALLOW_EXPIRED, targets)) {
      const day = entitlements.expiresAt?.slice(0, 10);
      throw new ForbiddenException({
        statusCode: 403,
        code: 'package_expired',
        message: `This stock's package ended${day ? ` on ${day}` : ''}. Contact Zemen Stock to renew it.`,
      });
    }

    const rule = this.reflector.getAllAndOverride<ModuleRule | undefined>(REQUIRES_MODULE, targets);
    if (!rule) return true;
    if (rule.modules.some((id) => entitlements.modules.includes(id))) return true;
    const method = context.switchToHttp().getRequest<Request>().method;
    if (rule.readable && method === 'GET') return true;
    throw new ForbiddenException({
      statusCode: 403,
      code: 'module_disabled',
      message: `${moduleLabel(rule.modules[0])} is not included in your package. Contact Zemen Stock to add it.`,
    });
  }
}
