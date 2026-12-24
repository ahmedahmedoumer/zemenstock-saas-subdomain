import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TradesQueryDto } from '../common/dto/trades-query.dto.js';
import { CreateTradeDto } from './dto/create-trade.dto.js';
import { PaymentDto } from './dto/payment.dto.js';
import { SalesService } from './sales.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleTrades } from '../common/visible-trades.js';

@RequiresModule('sales', { readable: true })
@RequiresPermission('sales', { record: 'sales', readable: true })
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  findAll(@Query() query: TradesQueryDto) {
    return visibleTrades('sales', query, (filters) => this.sales.findAll(filters));
  }

  @Get('next-reference')
  nextReference() {
    return this.sales.nextReference();
  }

  @Get(':id/payments')
  payments(@Param('id') id: string) {
    return this.sales.payments(id);
  }

  @Post(':id/payments')
  @RequiresPermission('sales', { action: 'edit', record: 'sales' })
  addPayment(@Param('id') id: string, @Body() body: PaymentDto) {
    return this.sales.addPayment(id, body);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.sales.findOne(id);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  importFile(@UploadedFile() file?: { buffer?: Buffer; originalname?: string }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV, Excel, or PDF file');
    return this.sales.importFile(file.buffer, file.originalname ?? '');
  }

  @Post()
  create(@Body() body: CreateTradeDto) {
    return this.sales.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: CreateTradeDto) {
    return this.sales.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.sales.remove(id);
  }
}
