import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CreateTradeDto } from './dto/create-trade.dto.js';
import { SaleDraftsService } from './sale-drafts.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('sales', { readable: true })
@Controller('sales/drafts')
export class SaleDraftsController {
  constructor(private readonly drafts: SaleDraftsService) {}

  @Get()
  findAll() {
    return this.drafts.findAll();
  }

  @Get('next-reference')
  nextReference() {
    return this.drafts.nextReference();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.drafts.findOne(id);
  }

  @Post()
  create(@Body() body: CreateTradeDto) {
    return this.drafts.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: CreateTradeDto) {
    return this.drafts.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.drafts.remove(id);
  }

  @Post(':id/approve')
  approve(@Param('id') id: string) {
    return this.drafts.approve(id);
  }

  @Post(':id/reject')
  reject(@Param('id') id: string) {
    return this.drafts.reject(id);
  }
}
