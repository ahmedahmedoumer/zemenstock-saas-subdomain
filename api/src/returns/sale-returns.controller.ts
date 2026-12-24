import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { PaymentDto } from '../sales/dto/payment.dto.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { SaveReturnDto } from './dto/save-return.dto.js';
import { ReturnsService } from './returns.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('sales-return', { readable: true })
@RequiresPermission('sales-return', { record: 'stock_returns', readable: true })
@Controller('sale-returns')
export class SaleReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('sales-return', await this.returns.search('sale', query));
  }

  @Get('source/:id')
  @RequiresPermission('sales-return', { record: 'sales', warehouseOnly: true })
  source(@Param('id') id: string) {
    return this.returns.source('sale', id);
  }

  @Get(':id/payments')
  payments(@Param('id') id: string) {
    return this.returns.payments('sale', id);
  }

  @Post(':id/payments')
  @RequiresPermission('sales-return', { action: 'edit', record: 'stock_returns' })
  addPayment(@Param('id') id: string, @Body() body: PaymentDto) {
    return this.returns.addPayment('sale', id, body);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.returns.one('sale', id);
  }

  @Post()
  create(@Body() body: SaveReturnDto) {
    return this.returns.create('sale', body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: SaveReturnDto) {
    return this.returns.update('sale', id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.returns.remove('sale', id);
  }
}
