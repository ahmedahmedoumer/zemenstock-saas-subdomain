import { Body, Controller, Delete, Get, Header, Param, Patch, Post } from '@nestjs/common';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { WarehousesService } from './warehouses.service.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresPermission('setting', { readable: true })
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=30')
  findAll() {
    return this.warehouses.findAll();
  }

  @Post()
  create(@Body() body: CreateWarehouseDto) {
    return this.warehouses.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateWarehouseDto) {
    return this.warehouses.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.warehouses.remove(id);
  }
}
