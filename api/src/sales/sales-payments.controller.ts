import { Controller, Get } from '@nestjs/common';
import { SalesService } from './sales.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('sales', { readable: true })
@Controller('sales-payments')
export class SalesPaymentsController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  findAll() {
    return this.sales.listPayments();
  }
}
