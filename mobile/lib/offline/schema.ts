/** Local SQLite schema. Tables survive app restarts because they live in a tenant-scoped database file. */
const FIRST = `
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

/** Every table that holds a stock's records, with the column that names the stock. */
const TENANT_TABLES = [
  "products",
  "categories",
  "units",
  "warehouses",
  "inventory_balances",
  "batches",
  "people",
  "sales",
  "sale_items",
  "purchases",
  "purchase_items",
  "stock_transfers",
  "stock_transfer_items",
  "stock_adjustments",
  "stock_adjustment_items",
  "stock_returns",
  "stock_return_items",
  "payments",
  "banks",
  "stock_movements",
  "company_settings",
  "entitlements_cache",
  "reply_cache",
  "id_map",
  "sync_queue",
  "sync_metadata",
  "sync_conflicts",
];

/**
 * Changes know the operation that sends them, so an answer from the server settles exactly what that
 * operation did. The next pull starts from the beginning, which corrects anything the first version
 * of the store counted twice.
 */
const SECOND = `
${TENANT_TABLES.map((table) => `UPDATE OR REPLACE ${table} SET tenant_id = '{slug}' WHERE tenant_id <> '{slug}';`).join("\n")}

CREATE TABLE IF NOT EXISTS expense_categories (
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

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  server_id TEXT,
  reference TEXT NOT NULL,
  category_id TEXT,
  category_name TEXT,
  warehouse_id TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_method TEXT,
  bank_id TEXT,
  payslip_url TEXT,
  schedule TEXT NOT NULL DEFAULT 'fixed',
  date TEXT,
  start_date TEXT,
  end_date TEXT,
  details TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  confirmation TEXT NOT NULL DEFAULT 'local',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT
);

ALTER TABLE sync_queue ADD COLUMN user_id TEXT;
ALTER TABLE sync_queue ADD COLUMN document_id TEXT;
ALTER TABLE sync_queue ADD COLUMN attempted_at TEXT;
ALTER TABLE sync_queue ADD COLUMN next_attempt_at TEXT;
ALTER TABLE sync_metadata ADD COLUMN server_tenant_id TEXT;
ALTER TABLE sync_metadata ADD COLUMN user_id TEXT;
ALTER TABLE stock_movements ADD COLUMN operation_id TEXT;
ALTER TABLE payments ADD COLUMN operation_id TEXT;

UPDATE sync_queue SET attempted_at = created_at WHERE status <> 'pending' OR retry_count > 0;
UPDATE sync_queue SET document_id = json_extract(payload, '$.documentId') WHERE entity_type = 'payment';
DELETE FROM sync_queue WHERE status = 'synced';
DELETE FROM stock_movements WHERE confirmation = 'server';
UPDATE stock_movements SET operation_id = (
  SELECT q.id FROM sync_queue q WHERE q.entity_id = stock_movements.source_id ORDER BY q.rowid DESC LIMIT 1
);
DELETE FROM stock_movements WHERE operation_id IS NULL;
UPDATE payments SET operation_id = (
  SELECT q.id FROM sync_queue q WHERE q.entity_id = payments.id OR q.entity_id = payments.source_id ORDER BY q.rowid ASC LIMIT 1
) WHERE confirmation = 'local';
DELETE FROM payments WHERE confirmation = 'local' AND operation_id IS NULL;
UPDATE sync_metadata SET cursor = NULL;

DROP INDEX IF EXISTS products_tenant_code;
CREATE INDEX IF NOT EXISTS products_code ON products (code COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS products_live ON products (tenant_id, deleted_at, name);
CREATE INDEX IF NOT EXISTS sync_queue_entity ON sync_queue (entity_id);
CREATE INDEX IF NOT EXISTS sync_queue_document ON sync_queue (document_id);
CREATE INDEX IF NOT EXISTS sync_conflicts_operation ON sync_conflicts (operation_id);
CREATE INDEX IF NOT EXISTS movements_operation ON stock_movements (operation_id);
CREATE INDEX IF NOT EXISTS payments_operation ON payments (operation_id);
CREATE INDEX IF NOT EXISTS payments_bank ON payments (bank_id);
CREATE INDEX IF NOT EXISTS payments_created ON payments (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS sales_party ON sales (party_id);
CREATE INDEX IF NOT EXISTS purchases_party ON purchases (party_id);
CREATE INDEX IF NOT EXISTS returns_source ON stock_returns (source_id);
CREATE INDEX IF NOT EXISTS return_items_return ON stock_return_items (return_id);
CREATE INDEX IF NOT EXISTS transfer_items_transfer ON stock_transfer_items (transfer_id);
CREATE INDEX IF NOT EXISTS adjustment_items_adjustment ON stock_adjustment_items (adjustment_id);
${["warehouses", "people", "purchases", "stock_transfers", "stock_adjustments", "stock_returns", "payments", "banks", "expenses", "expense_categories"]
  .map((table) => `CREATE INDEX IF NOT EXISTS ${table}_server ON ${table} (server_id);`)
  .join("\n")}
`;

/** Run in order, each once. Add a new one for a change. A phone may be coming from any earlier one. */
export const MIGRATIONS: { version: number; sql: (slug: string) => string }[] = [
  { version: 1, sql: () => FIRST },
  { version: 2, sql: (slug) => SECOND.replaceAll("{slug}", slug.replaceAll("'", "''")) },
  // Reads everything once more, so accounts already on the phone show whether they are on.
  { version: 3, sql: () => "ALTER TABLE people ADD COLUMN active INTEGER NOT NULL DEFAULT 1; UPDATE sync_metadata SET cursor = NULL;" },
];
