import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdjustmentsModule } from '../adjustments/adjustments.module.js';
import { BanksModule } from '../banks/banks.module.js';
import { EntitlementsModule } from '../entitlements/entitlements.module.js';
import { ExpenseCategoriesModule } from '../expense-categories/expense-categories.module.js';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { PeopleModule } from '../people/people.module.js';
import { ProductsModule } from '../products/products.module.js';
import { PurchasesModule } from '../purchases/purchases.module.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { TransfersModule } from '../transfers/transfers.module.js';
import { WarehousesModule } from '../warehouses/warehouses.module.js';
import { SyncChange } from './entities/sync-change.entity.js';
import { SyncIdMap } from './entities/sync-id-map.entity.js';
import { SyncOperation } from './entities/sync-operation.entity.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SyncOperation, SyncChange, SyncIdMap]),
    ProductsModule,
    WarehousesModule,
    PeopleModule,
    SalesModule,
    PurchasesModule,
    AdjustmentsModule,
    TransfersModule,
    ReturnsModule,
    BanksModule,
    SettingsModule,
    EntitlementsModule,
    TransactionsModule,
    ExpensesModule,
    ExpenseCategoriesModule,
  ],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
