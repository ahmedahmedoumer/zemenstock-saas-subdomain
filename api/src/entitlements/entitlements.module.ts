import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EntitlementGuard } from './entitlement.guard.js';
import { EntitlementsController } from './entitlements.controller.js';
import { EntitlementsService } from './entitlements.service.js';

@Global()
@Module({
  controllers: [EntitlementsController],
  providers: [EntitlementsService, { provide: APP_GUARD, useClass: EntitlementGuard }],
  exports: [EntitlementsService],
})
export class EntitlementsModule {}
