import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { PERMISSION_RULE, type PermissionRule } from './access.decorators.js';
import { limitedAccess } from './context.js';
import { allows, assertRecord, denied, type AccessAction } from './policy.js';

const METHOD_ACTION: Record<string, AccessAction> = {
  GET: 'open',
  HEAD: 'open',
  POST: 'create',
  PUT: 'edit',
  PATCH: 'edit',
  DELETE: 'delete',
};

/** Checks the signed-in person's role on every route. A route without a rule is closed to staff. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const access = limitedAccess();
    if (!access) return true;
    const rule = this.reflector.getAllAndOverride<PermissionRule | undefined>(PERMISSION_RULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) throw denied();
    if (rule.everyone === 'members') return true;
    // A login attached to the stock without a People record has not been given anything yet.
    if (!access.personId) throw denied("Your account is not on this stock's staff list yet.");
    if (rule.everyone !== undefined) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const reading = request.method === 'GET' || request.method === 'HEAD';
    const id = request.params.id;
    // The list handlers drop rows this person may not see. A single record still needs the check below.
    if (reading && rule.readable && !(rule.record && id)) return true;

    const actions = rule.actions ?? [METHOD_ACTION[request.method]];
    const allowed = rule.modules.some((module) => actions.some((action) => action && allows(access, module, action)));
    if (!allowed) throw denied();

    if (rule.record && typeof id === 'string') {
      await assertRecord(this.dataSource, rule.modules[0], rule.record, id, { warehouseOnly: rule.warehouseOnly });
    }
    return true;
  }
}
