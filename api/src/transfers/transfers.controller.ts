import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { DecisionDto } from './dto/decision.dto.js';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import { TransfersService } from './transfers.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { visibleRows } from '../access/policy.js';

@RequiresModule('transfer', { readable: true })
@RequiresPermission('transfer', { record: 'transfers', readable: true })
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Get()
  async findAll(@Query() query: ListQueryDto) {
    return visibleRows('transfer', await this.transfers.findAll(query));
  }

  @Get('next-reference')
  nextReference() {
    return this.transfers.nextReference();
  }

  @Post()
  create(@Body() body: CreateTransferDto) {
    return this.transfers.create(body);
  }

  @Post(':id/approve')
  @RequiresPermission('transfer', { action: 'edit', record: 'transfers' })
  approve(@Param('id') id: string, @Body() body: DecisionDto) {
    return this.transfers.decide(id, body.userId, 'approved');
  }

  @Post(':id/reject')
  @RequiresPermission('transfer', { action: 'edit', record: 'transfers' })
  reject(@Param('id') id: string, @Body() body: DecisionDto) {
    return this.transfers.decide(id, body.userId, 'rejected');
  }
}
