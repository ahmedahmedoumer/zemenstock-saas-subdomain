import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { PaymentDto } from '../sales/dto/payment.dto.js';
import { SaveReturnDto } from './dto/save-return.dto.js';
import { ReturnsService } from './returns.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('purchase-return', { readable: true })
@Controller('purchase-returns')
export class PurchaseReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  findAll() {
    return this.returns.list('purchase');
  }

  @Get('source/:id')
  source(@Param('id') id: string) {
    return this.returns.source('purchase', id);
  }

  @Get(':id/payments')
  payments(@Param('id') id: string) {
    return this.returns.payments('purchase', id);
  }

  @Post(':id/payments')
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
