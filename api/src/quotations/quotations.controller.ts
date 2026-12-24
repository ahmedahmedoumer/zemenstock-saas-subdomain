import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateQuotationDto } from './dto/create-quotation.dto.js';
import { UpdateQuotationStatusDto } from './dto/update-quotation-status.dto.js';
import { QuotationsService } from './quotations.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('quotations', { readable: true })
@RequiresPermission('quotations', { record: 'quotations', readable: true })
@Controller('quotations')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('quotations', await this.quotations.findAll(query));
  }

  @Get('next-reference')
  nextReference() {
    return this.quotations.nextReference();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.quotations.findOne(id);
  }

  @Post()
  create(@Body() body: CreateQuotationDto) {
    return this.quotations.create(body);
  }

  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() body: UpdateQuotationStatusDto) {
    return this.quotations.updateStatus(id, body.status);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: CreateQuotationDto) {
    return this.quotations.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.quotations.remove(id);
  }
}
