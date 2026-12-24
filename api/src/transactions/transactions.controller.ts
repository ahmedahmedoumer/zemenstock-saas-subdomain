import { Controller, Get, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import type { PayslipFile } from '../common/payslip.js';
import { TransactionsService } from './transactions.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('accounting', { readable: true })
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  findAll(@Query() query: ListQueryDto) {
    return this.transactions.findAll(query);
  }

  @Post('payslip')
  @RequiresModule(['accounting', 'sales', 'purchases', 'sales-return', 'purchase-return'])
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  upload(@UploadedFile() file?: PayslipFile) {
    return this.transactions.uploadPayslip(file);
  }
}
