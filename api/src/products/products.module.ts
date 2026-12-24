import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdjustmentLine } from '../adjustments/entities/adjustment-line.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { QuotationLine } from '../quotations/entities/quotation-line.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { Product } from './entities/product.entity.js';
import { Unit } from './entities/unit.entity.js';
import { Stock } from './entities/stock.entity.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { UnitsController } from './units.controller.js';
import { UnitsService } from './units.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, Stock, Unit, Warehouse, PurchaseLine, SaleLine, AdjustmentLine, QuotationLine])],
  controllers: [ProductsController, UnitsController],
  providers: [ProductsService, UnitsService],
  exports: [ProductsService, UnitsService],
})
export class ProductsModule {}
