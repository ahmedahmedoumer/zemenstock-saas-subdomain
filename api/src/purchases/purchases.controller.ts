import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TradesQueryDto } from '../common/dto/trades-query.dto.js';
import { CreateTradeDto } from './dto/create-trade.dto.js';
import { PaymentDto } from './dto/payment.dto.js';
import { PurchasesService } from './purchases.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleTrades } from '../common/visible-trades.js';

@RequiresModule('purchases', { readable: true })
@RequiresPermission('purchases', { record: 'purchases', readable: true })
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  findAll(@Query() query: TradesQueryDto) {
    return visibleTrades('purchases', query, (filters) => this.purchases.findAll(filters));
  }

  @Get('next-reference')
  nextReference() {
    return this.purchases.nextReference();
  }

  @Get(':id/payments')
  payments(@Param('id') id: string) {
    return this.purchases.payments(id);
  }

  @Post(':id/payments')
  @RequiresPermission('purchases', { action: 'edit', record: 'purchases' })
  addPayment(@Param('id') id: string, @Body() body: PaymentDto) {
    return this.purchases.addPayment(id, body);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.purchases.findOne(id);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  importFile(@UploadedFile() file?: { buffer?: Buffer; originalname?: string }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV, Excel, or PDF file');
    return this.purchases.importFile(file.buffer, file.originalname ?? '');
  }

  @Post()
  create(@Body() body: CreateTradeDto) {
    return this.purchases.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: CreateTradeDto) {
    return this.purchases.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.purchases.remove(id);
  }
}
