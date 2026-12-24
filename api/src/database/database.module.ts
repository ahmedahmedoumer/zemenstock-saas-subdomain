import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdjustmentLine } from '../adjustments/entities/adjustment-line.entity.js';
import { Adjustment } from '../adjustments/entities/adjustment.entity.js';
import { Bank } from '../banks/entities/bank.entity.js';
import { ExpenseCategory } from '../expense-categories/entities/expense-category.entity.js';
import { Expense } from '../expenses/entities/expense.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Attendance } from '../hrm/entities/attendance.entity.js';
import { Holiday } from '../hrm/entities/holiday.entity.js';
import { LeaveRequest } from '../hrm/entities/leave-request.entity.js';
import { LeaveType } from '../hrm/entities/leave-type.entity.js';
import { PayLine } from '../hrm/entities/pay-line.entity.js';
import { PayRun } from '../hrm/entities/pay-run.entity.js';
import { StaffPay } from '../hrm/entities/staff-pay.entity.js';
import { ProductionLine } from '../production/entities/production-line.entity.js';
import { ProductionRun } from '../production/entities/production.entity.js';
import { RecipeLine } from '../production/entities/recipe-line.entity.js';
import { Recipe } from '../production/entities/recipe.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Unit } from '../products/entities/unit.entity.js';
import { QuotationLine } from '../quotations/entities/quotation-line.entity.js';
import { Quotation } from '../quotations/entities/quotation.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { Purchase } from '../purchases/entities/purchase.entity.js';
import { StockReturnLine } from '../returns/entities/stock-return-line.entity.js';
import { StockReturn } from '../returns/entities/stock-return.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import {
  StoreAccount,
  StoreAddress,
  StoreBanner,
  StoreBrand,
  StoreCart,
  StoreCartItem,
  StoreCategory,
  StoreCollection,
  StoreCollectionProduct,
  StoreDiscount,
  StoreFeatured,
  StoreInquiry,
  StoreListing,
  StoreOrder,
  StoreReview,
  StoreSession,
  StoreSetting,
  StoreShippingMethod,
  StoreWishlist,
} from '../storefront/entities.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { TransferLine } from '../transfers/entities/transfer-line.entity.js';
import { Transfer } from '../transfers/entities/transfer.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { Membership } from '../tenancy/membership.entity.js';
import { TenantSubscriber } from '../tenancy/subscriber.js';
import { CompanySetting } from '../settings/company-setting.entity.js';
import { LocaleEntry } from '../i18n/locale-entry.entity.js';
import { SyncChange } from '../sync/entities/sync-change.entity.js';
import { SyncIdMap } from '../sync/entities/sync-id-map.entity.js';
import { SyncOperation } from '../sync/entities/sync-operation.entity.js';
import { SyncChangeSubscriber } from '../sync/sync.subscriber.js';
import { Tenant } from '../tenancy/tenant.entity.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('DB_HOST') ?? (process.env.NODE_ENV === 'production' ? undefined : 'localhost'),
        port: Number(config.get<string>('DB_PORT') ?? 5432),
        username: config.get<string>('DB_USERNAME') ?? (process.env.NODE_ENV === 'production' ? undefined : 'myuser'),
        password: config.get<string>('DB_PASSWORD') ?? (process.env.NODE_ENV === 'production' ? undefined : 'StrongPassword123'),
        database: config.get<string>('DB_DATABASE') ?? (process.env.NODE_ENV === 'production' ? undefined : 'mydb'),
        entities: [
          Warehouse,
          Bank,
          Person,
          Product,
          Unit,
          Stock,
          Purchase,
          PurchaseLine,
          Sale,
          SaleLine,
          StockReturn,
          StockReturnLine,
          Transaction,
          Transfer,
          TransferLine,
          ExpenseCategory,
          Expense,
          Adjustment,
          AdjustmentLine,
          Recipe,
          RecipeLine,
          ProductionRun,
          ProductionLine,
          Attendance,
          LeaveRequest,
          LeaveType,
          Holiday,
          StaffPay,
          PayRun,
          PayLine,
          Quotation,
          QuotationLine,
          StoreAccount,
          StoreSession,
          StoreAddress,
          StoreCategory,
          StoreBrand,
          StoreCollection,
          StoreCollectionProduct,
          StoreDiscount,
          StoreReview,
          StoreFeatured,
          StoreInquiry,
          StoreListing,
          StoreCart,
          StoreCartItem,
          StoreWishlist,
          StoreShippingMethod,
          StoreBanner,
          StoreSetting,
          StoreOrder,
          Tenant,
          Membership,
          CompanySetting,
          LocaleEntry,
          SyncOperation,
          SyncChange,
          SyncIdMap,
        ],
        subscribers: [TenantSubscriber, SyncChangeSubscriber],
        // This app has no migration files. Keep schema sync on unless TYPEORM_SYNC=false.
        synchronize: (config.get<string>('TYPEORM_SYNC') ?? 'true') !== 'false',
        extra: {
          max: Number(config.get<string>('DB_POOL_SIZE') ?? 10),
        },
      }),
    }),
  ],
  providers: [SeedService],
})
export class DatabaseModule {}
