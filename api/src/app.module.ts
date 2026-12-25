import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AccessModule } from './access/access.module.js';
import { AccountsModule } from './accounts/accounts.module.js';
import { AdjustmentsModule } from './adjustments/adjustments.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { AuditModule } from './audit/audit.module.js';
import { BanksModule } from './banks/banks.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EntitlementsModule } from './entitlements/entitlements.module.js';
import { ExpenseCategoriesModule } from './expense-categories/expense-categories.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { HrmModule } from './hrm/hrm.module.js';
import { PeopleModule } from './people/people.module.js';
import { ProductionModule } from './production/production.module.js';
import { ProductsModule } from './products/products.module.js';
import { QuotationsModule } from './quotations/quotations.module.js';
import { PurchasesModule } from './purchases/purchases.module.js';
import { ReturnsModule } from './returns/returns.module.js';
import { SalesModule } from './sales/sales.module.js';
import { I18nModule } from './i18n/i18n.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StorefrontModule } from './storefront/storefront.module.js';
import { SyncModule } from './sync/sync.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { TransfersModule } from './transfers/transfers.module.js';
import { WarehousesModule } from './warehouses/warehouses.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'backend',
    }),
    DatabaseModule,
    EntitlementsModule,
    AccessModule,
    AccountsModule,
    AssistantModule,
    AuditModule,
    WarehousesModule,
    BanksModule,
    ProductsModule,
    ProductionModule,
    AdjustmentsModule,
    QuotationsModule,
    PeopleModule,
    TransactionsModule,
    PurchasesModule,
    SalesModule,
    ReturnsModule,
    TransfersModule,
    ExpenseCategoriesModule,
    ExpensesModule,
    HrmModule,
    DashboardModule,
    StorefrontModule,
    SettingsModule,
    I18nModule,
    SyncModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
