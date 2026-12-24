import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { SaveProductionDto } from './dto/save-production.dto.js';
import { ProductionService } from './production.service.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('production')
@RequiresPermission('production', { record: 'productions', readable: true })
@Controller('production')
export class ProductionController {
  constructor(private readonly production: ProductionService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('production', await this.production.findAll(query));
  }

  @Get('next-reference')
  nextReference() {
    return this.production.nextReference();
  }

  @Get('report')
  report(@Query('from') from?: string, @Query('to') to?: string, @Query('warehouseId') warehouseId?: string) {
    return this.production.report({ from, to, warehouseId });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.production.findOne(id);
  }

  @Post()
  create(@Body() body: SaveProductionDto) {
    return this.production.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: SaveProductionDto) {
    return this.production.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.production.remove(id);
  }
}
