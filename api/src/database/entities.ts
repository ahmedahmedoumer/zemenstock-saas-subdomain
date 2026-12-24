import { PermissionGroup } from '../access/permission-group.entity.js';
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
import { SaleDraftLine } from '../sales/entities/sale-draft-line.entity.js';
import { SaleDraft } from '../sales/entities/sale-draft.entity.js';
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
import { CompanySetting } from '../settings/company-setting.entity.js';
import { LocaleEntry } from '../i18n/locale-entry.entity.js';
import { SyncChange } from '../sync/entities/sync-change.entity.js';
import { SyncIdMap } from '../sync/entities/sync-id-map.entity.js';
import { SyncOperation } from '../sync/entities/sync-operation.entity.js';
import { Tenant } from '../tenancy/tenant.entity.js';
import { AuditLog } from '../audit/audit-log.entity.js';
import { StockMovement } from '../products/entities/stock-movement.entity.js';

export const entities = [
  Warehouse,
  Bank,
  Person,
  Product,
  Unit,
  Stock,
  StockMovement,
  Purchase,
  PurchaseLine,
  Sale,
  SaleLine,
  SaleDraft,
  SaleDraftLine,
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
  PermissionGroup,
  LocaleEntry,
  SyncOperation,
  SyncChange,
  SyncIdMap,
  AuditLog,
];
