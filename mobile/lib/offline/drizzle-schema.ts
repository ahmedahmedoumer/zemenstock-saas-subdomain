import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Drizzle table definitions for the local SQLite database. Runtime queries go through the repository layer. */

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    serverId: text("server_id"),
    name: text("name").notNull(),
    code: text("code").notNull(),
    cost: real("cost").notNull(),
    price: real("price").notNull(),
    unit: text("unit").notNull(),
    warehouseId: text("warehouse_id").notNull(),
    category: text("category"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    syncStatus: text("sync_status").notNull(),
    version: integer("version").notNull(),
  },
  (table) => [uniqueIndex("products_tenant_code_orm").on(table.tenantId, table.code)],
);

export const warehouses = sqliteTable("warehouses", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  serverId: text("server_id"),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  syncStatus: text("sync_status").notNull(),
});

export const inventoryBalances = sqliteTable("inventory_balances", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  productId: text("product_id").notNull(),
  warehouseId: text("warehouse_id").notNull(),
  qty: real("qty").notNull(),
  confirmedQty: real("confirmed_qty").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const syncQueue = sqliteTable("sync_queue", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  operationType: text("operation_type").notNull(),
  tenantId: text("tenant_id").notNull(),
  payload: text("payload").notNull(),
  createdAt: text("created_at").notNull(),
  retryCount: integer("retry_count").notNull(),
  status: text("status").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
});

export const syncMetadata = sqliteTable("sync_metadata", {
  tenantId: text("tenant_id").primaryKey(),
  cursor: text("cursor"),
  lastSyncedAt: text("last_synced_at"),
  deviceId: text("device_id").notNull(),
});
