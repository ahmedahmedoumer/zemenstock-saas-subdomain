/** Local SQLite schema. Tables survive app restarts because they live in a tenant-scoped database file. */
export const SCHEMA_VERSION = 1;

export const MIGRATION_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  name TEXT NOT NULL,
  generic_name TEXT,
  code TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL,
  purchase_unit TEXT,
  sales_unit TEXT,
  discount REAL NOT NULL DEFAULT 0,
  order_tax REAL NOT NULL DEFAULT 0,
  tax_type TEXT NOT NULL DEFAULT 'exclusive',
  warehouse_id TEXT NOT NULL,
  category TEXT,
  brand TEXT,
  model TEXT,
  barcode_symbology TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  has_commission INTEGER NOT NULL DEFAULT 0,
  commission_type TEXT,
  commission_value REAL,
  note TEXT,
  stock_alert REAL,
  image_url TEXT,
  image_urls TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  confirmation TEXT NOT NULL DEFAULT 'server',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS products_tenant_code ON products (tenant_id, code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS products_tenant_name ON products (tenant_id, name);
CREATE INDEX IF NOT EXISTS products_server_id ON products (server_id);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS categories_tenant_name ON categories (tenant_id, name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  country TEXT,
  city TEXT,
  zip_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS inventory_balances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  confirmed_qty REAL NOT NULL DEFAULT 0,
  stock_alert REAL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, product_id, warehouse_id)
);
CREATE INDEX IF NOT EXISTS inventory_product ON inventory_balances (tenant_id, product_id);
CREATE INDEX IF NOT EXISTS inventory_warehouse ON inventory_balances (tenant_id, warehouse_id);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  batch_no TEXT,
  expiry_date TEXT,
  qty REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS batches_product_wh ON batches (tenant_id, product_id, warehouse_id);
CREATE INDEX IF NOT EXISTS batches_expiry ON batches (tenant_id, expiry_date);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  telegram_username TEXT,
  warehouse_id TEXT,
  warehouse_ids TEXT,
  all_warehouses INTEGER NOT NULL DEFAULT 0,
  permission_group_id TEXT,
  owner INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS people_role ON people (tenant_id, role);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  reference TEXT NOT NULL,
  party_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL,
  payment_method TEXT,
  bank_id TEXT,
  paid_amount REAL NOT NULL DEFAULT 0,
  fulfillment_status TEXT NOT NULL DEFAULT 'completed',
  notes TEXT,
  date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS sales_created ON sales (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS sales_server_id ON sales (server_id);

CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  qty REAL NOT NULL,
  unit TEXT,
  unit_price REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  tax_type TEXT NOT NULL DEFAULT 'exclusive',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sale_items_sale ON sale_items (sale_id);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  reference TEXT NOT NULL,
  party_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL,
  payment_method TEXT,
  bank_id TEXT,
  paid_amount REAL NOT NULL DEFAULT 0,
  fulfillment_status TEXT NOT NULL DEFAULT 'received',
  notes TEXT,
  date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS purchases_created ON purchases (tenant_id, created_at);

CREATE TABLE IF NOT EXISTS purchase_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  qty REAL NOT NULL,
  unit TEXT,
  unit_price REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  tax_type TEXT NOT NULL DEFAULT 'exclusive',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS purchase_items_purchase ON purchase_items (purchase_id);

CREATE TABLE IF NOT EXISTS stock_transfers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  reference TEXT NOT NULL,
  from_warehouse_id TEXT NOT NULL,
  to_warehouse_id TEXT NOT NULL,
  receiver_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  discount REAL NOT NULL DEFAULT 0,
  order_tax REAL NOT NULL DEFAULT 0,
  shipping REAL NOT NULL DEFAULT 0,
  date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  transfer_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  qty REAL NOT NULL,
  unit_cost REAL,
  discount REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  reference TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  notes TEXT,
  kind TEXT NOT NULL DEFAULT 'adjustment',
  date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_adjustment_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  adjustment_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  system_qty REAL NOT NULL,
  actual_qty REAL NOT NULL,
  difference REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_returns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  kind TEXT NOT NULL,
  reference TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  party_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  paid_amount REAL NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_return_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  return_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  qty REAL NOT NULL,
  unit_price REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  reference TEXT NOT NULL,
  party_name TEXT NOT NULL,
  method TEXT NOT NULL,
  bank_id TEXT,
  payslip_url TEXT,
  direction TEXT NOT NULL,
  amount REAL NOT NULL,
  warehouse_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS payments_source ON payments (tenant_id, source, source_id);

CREATE TABLE IF NOT EXISTS banks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  name TEXT NOT NULL,
  account_number TEXT,
  kind TEXT NOT NULL DEFAULT 'bank',
  opening_balance REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  qty REAL NOT NULL,
  reason TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  confirmation TEXT NOT NULL DEFAULT 'local',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS movements_source ON stock_movements (tenant_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS movements_product ON stock_movements (tenant_id, product_id, warehouse_id);

CREATE TABLE IF NOT EXISTS company_settings (
  tenant_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);

CREATE TABLE IF NOT EXISTS entitlements_cache (
  tenant_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reply_cache (
  tenant_id TEXT NOT NULL,
  reply_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, reply_key, user_id)
);

CREATE TABLE IF NOT EXISTS id_map (
  tenant_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  local_id TEXT NOT NULL,
  server_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, entity_type, local_id)
);
CREATE INDEX IF NOT EXISTS id_map_server ON id_map (tenant_id, entity_type, server_id);

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  depends_on TEXT,
  last_error TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  priority INTEGER NOT NULL DEFAULT 100
);
CREATE INDEX IF NOT EXISTS sync_queue_status ON sync_queue (tenant_id, status, priority, created_at);

CREATE TABLE IF NOT EXISTS sync_metadata (
  tenant_id TEXT PRIMARY KEY,
  cursor TEXT,
  last_synced_at TEXT,
  last_push_at TEXT,
  last_error TEXT,
  device_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS sync_conflicts_open ON sync_conflicts (tenant_id, resolved_at);
`;
