import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { Purchase } from '../purchases/entities/purchase.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { StockReturnLine } from './entities/stock-return-line.entity.js';
import { StockReturn } from './entities/stock-return.entity.js';
import { PurchaseReturnsController } from './purchase-returns.controller.js';
import { ReturnsService } from './returns.service.js';
import { SaleReturnsController } from './sale-returns.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StockReturn,
      StockReturnLine,
      Sale,
      SaleLine,
      Purchase,
      PurchaseLine,
      Person,
      Warehouse,
      Bank,
      Product,
      Stock,
      Transaction,
    ]),
  ],
  controllers: [SaleReturnsController, PurchaseReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
