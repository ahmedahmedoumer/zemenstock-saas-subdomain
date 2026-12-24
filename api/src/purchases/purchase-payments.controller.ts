import { Controller, Get } from '@nestjs/common';
import { PurchasesService } from './purchases.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('purchases', { readable: true })
@RequiresPermission('purchases', { readable: true })
@Controller('purchase-payments')
export class PurchasePaymentsController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  async findAll() {
    return visibleRows('purchases', await this.purchases.listPayments());
  }
}
