import { Controller, Get } from '@nestjs/common';
import { SalesService } from './sales.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('sales', { readable: true })
@RequiresPermission('sales', { readable: true })
@Controller('sales-payments')
export class SalesPaymentsController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  async findAll() {
    return visibleRows('sales', await this.sales.listPayments());
  }
}
