import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { PaymentDto } from '../sales/dto/payment.dto.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { SaveReturnDto } from './dto/save-return.dto.js';
import { ReturnsService } from './returns.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('purchase-return', { readable: true })
@RequiresPermission('purchase-return', { record: 'stock_returns', readable: true })
@Controller('purchase-returns')
export class PurchaseReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('purchase-return', await this.returns.search('purchase', query));
  }

  @Get('source/:id')
  @RequiresPermission('purchase-return', { record: 'purchases', warehouseOnly: true })
  source(@Param('id') id: string) {
    return this.returns.source('purchase', id);
  }

  @Get(':id/payments')
  payments(@Param('id') id: string) {
    return this.returns.payments('purchase', id);
  }

  @Post(':id/payments')
  @RequiresPermission('purchase-return', { action: 'edit', record: 'stock_returns' })
  addPayment(@Param('id') id: string, @Body() body: PaymentDto) {
    return this.returns.addPayment('purchase', id, body);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.returns.one('purchase', id);
  }

  @Post()
  create(@Body() body: SaveReturnDto) {
    return this.returns.create('purchase', body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: SaveReturnDto) {
    return this.returns.update('purchase', id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.returns.remove('purchase', id);
  }
}
