import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { AdjustmentsService } from './adjustments.service.js';
import { CreateAdjustmentDto } from './dto/create-adjustment.dto.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('adjustment', { readable: true })
@RequiresPermission('adjustment', { record: 'adjustments', readable: true })
@Controller('adjustments')
export class AdjustmentsController {
  constructor(private readonly adjustments: AdjustmentsService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('adjustment', await this.adjustments.findAll(query));
  }

  @Get('next-reference')
  nextReference() {
    return this.adjustments.nextReference();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.adjustments.findOne(id);
  }

  @Post()
  create(@Body() body: CreateAdjustmentDto) {
    return this.adjustments.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: CreateAdjustmentDto) {
    return this.adjustments.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.adjustments.remove(id);
  }
}
