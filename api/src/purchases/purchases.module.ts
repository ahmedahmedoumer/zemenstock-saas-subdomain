import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { PurchaseLine } from './entities/purchase-line.entity.js';
import { Purchase } from './entities/purchase.entity.js';
import { PurchasePaymentsController } from './purchase-payments.controller.js';
import { PurchasesController } from './purchases.controller.js';
import { PurchasesService } from './purchases.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Purchase, PurchaseLine, Person, Warehouse, Bank, Product, Stock, Transaction]), ReturnsModule],
  controllers: [PurchasesController, PurchasePaymentsController],
  providers: [PurchasesService],
  exports: [PurchasesService],
})
export class PurchasesModule {}
