import { Controller, Get } from '@nestjs/common';
import { AllowExpired } from './entitlement.decorators.js';
import { EntitlementsService } from './entitlements.service.js';
import { AnyMember } from '../access/access.decorators.js';

@AnyMember()
@Controller('entitlements')
export class EntitlementsController {
  constructor(private readonly entitlements: EntitlementsService) {}

  /** The web and mobile apps read this to hide what the package leaves out. */
  @Get()
  @AllowExpired()
  current() {
    return this.entitlements.current();
  }
}
