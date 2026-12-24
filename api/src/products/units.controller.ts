import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { Allow } from 'class-validator';
import { UnitsService } from './units.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';

class UnitDto {
  @Allow()
  name?: string;

  @Allow()
  shortName?: string;
}

@RequiresModule('products', { readable: true })
@RequiresPermission(['products', 'unit'], { readable: true })
@Controller('units')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  @Get()
  findAll() {
    return this.units.findAll();
  }

  @Post()
  create(@Body() body: UnitDto) {
    return this.units.create(body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.units.remove(id);
  }
}
