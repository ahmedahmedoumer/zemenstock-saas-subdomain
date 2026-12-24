import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { SaleDraftLine } from './entities/sale-draft-line.entity.js';
import { SaleDraft } from './entities/sale-draft.entity.js';
import { SaleLine } from './entities/sale-line.entity.js';
import { Sale } from './entities/sale.entity.js';
import { SaleDraftsController } from './sale-drafts.controller.js';
import { SaleDraftsService } from './sale-drafts.service.js';
import { SalesPaymentsController } from './sales-payments.controller.js';
import { SalesController } from './sales.controller.js';
import { SalesService } from './sales.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Sale, SaleLine, SaleDraft, SaleDraftLine, Person, Warehouse, Bank, Product, Stock, Transaction]), ReturnsModule],
  controllers: [SaleDraftsController, SalesController, SalesPaymentsController],
  providers: [SalesService, SaleDraftsService],
  exports: [SalesService],
})
export class SalesModule {}
