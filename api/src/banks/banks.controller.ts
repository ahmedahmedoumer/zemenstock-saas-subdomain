import { Body, Controller, Delete, Get, Header, Param, Post } from '@nestjs/common';
import { BanksService } from './banks.service.js';
import { CreateBankDto } from './dto/create-bank.dto.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresModule('accounting', { readable: true })
@RequiresPermission('accounting', { readable: true })
@Controller('banks')
export class BanksController {
  constructor(private readonly banks: BanksService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=15')
  findAll() {
    return this.banks.findAll();
  }

  @Post()
  create(@Body() body: CreateBankDto) {
    return this.banks.create(body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.banks.remove(id);
  }
}
