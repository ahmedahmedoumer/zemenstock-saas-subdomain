import { Controller, Get } from '@nestjs/common';
import { PurchasesService } from './purchases.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('purchases', { readable: true })
@Controller('purchase-payments')
export class PurchasePaymentsController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  findAll() {
    return this.purchases.listPayments();
  }
}
