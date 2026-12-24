import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { AdjustmentsController } from './adjustments.controller.js';
import { AdjustmentsService } from './adjustments.service.js';
import { AdjustmentLine } from './entities/adjustment-line.entity.js';
import { Adjustment } from './entities/adjustment.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Adjustment, AdjustmentLine, Warehouse, Product, Stock])],
  controllers: [AdjustmentsController],
  providers: [AdjustmentsService],
  exports: [AdjustmentsService],
})
export class AdjustmentsModule {}
