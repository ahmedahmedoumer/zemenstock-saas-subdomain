import { Controller, Get, Query } from '@nestjs/common';
import { RequiresPermission } from '../access/access.decorators.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { StockMovementsQueryDto } from './dto/stock-movements-query.dto.js';
import { StockMovementsService } from './stock-movements.service.js';

@RequiresModule('products', { readable: true })
@RequiresPermission(['products', 'reports', 'adjustment'])
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly movements: StockMovementsService) {}

  @Get()
  findAll(@Query() query: StockMovementsQueryDto) {
    return this.movements.findAll(query);
  }

  @Get('summary')
  summary(@Query() query: StockMovementsQueryDto) {
    return this.movements.summary(query);
  }
}
