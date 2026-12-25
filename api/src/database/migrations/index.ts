import { Baseline1782259200000 } from './1782259200000-baseline.js';
import { PermissionGroups1782259260000 } from './1782259260000-permission-groups.js';
import { PhoneSync1782259320000 } from './1782259320000-phone-sync.js';
import { SaleDrafts1782259380000 } from './1782259380000-sale-drafts.js';
import { StockMovements1782259440000 } from './1782259440000-stock-movements.js';
import { TenantDefaults1782259500000 } from './1782259500000-tenant-defaults.js';
import { AccountStatus1782259560000 } from './1782259560000-account-status.js';
import { ReportDates1782259620000 } from './1782259620000-report-dates.js';
import { AssistantSetting1782259680000 } from './1782259680000-assistant-setting.js';

/** Oldest first. Add each new migration to the end of this list. */
export const migrations = [
  Baseline1782259200000,
  PermissionGroups1782259260000,
  PhoneSync1782259320000,
  SaleDrafts1782259380000,
  StockMovements1782259440000,
  TenantDefaults1782259500000,
  AccountStatus1782259560000,
  ReportDates1782259620000,
  AssistantSetting1782259680000,
];
