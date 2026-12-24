import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";
import { MIGRATIONS } from "@/lib/offline/schema";

vi.mock("@/lib/tenant", () => ({ readTenantSlug: async () => "shop" }));

it("keeps the unsent changes of a phone that has the first version", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "zemen-old-"));
  const old = new DatabaseSync(path.join(folder, "zemenstock-shop.db"));
  const at = "2026-01-01T08:00:00.000Z";
  old.exec(MIGRATIONS[0].sql("shop"));
  old.exec(`
    INSERT INTO schema_migrations VALUES (1, '${at}');
    INSERT INTO sync_metadata (tenant_id, cursor, device_id) VALUES ('tenant-id', '42', 'device');
    INSERT INTO sales (id, tenant_id, reference, party_id, warehouse_id, payment_status, paid_amount, created_at, updated_at)
      VALUES ('sale', 'tenant-id', 'SL_0001', 'person', 'shop', 'paid', 20, '${at}', '${at}');
    INSERT INTO payments (id, tenant_id, source, source_id, reference, party_name, method, direction, amount, created_at, updated_at)
      VALUES ('waiting', 'tenant-id', 'sale', 'sale', 'SL_0001', 'Sara', 'cash', 'in', 20, '${at}', '${at}'),
             ('stale', 'tenant-id', 'sale', 'long-gone', 'SL_0000', 'Sara', 'cash', 'in', 9, '${at}', '${at}');
    INSERT INTO inventory_balances (id, tenant_id, product_id, warehouse_id, qty, confirmed_qty, updated_at)
      VALUES ('balance', 'tenant-id', 'soap', 'shop', 3, 10, '${at}');
    INSERT INTO stock_movements (id, tenant_id, product_id, warehouse_id, qty, reason, source_type, source_id, created_at)
      VALUES ('waiting', 'tenant-id', 'soap', 'shop', -1, 'sale', 'sale', 'sale', '${at}'),
             ('drift', 'tenant-id', 'soap', 'shop', -6, 'sale', 'sale:undo', 'long-gone', '${at}');
    INSERT INTO sync_queue (id, entity_type, entity_id, operation_type, tenant_id, payload, created_at, status, idempotency_key)
      VALUES ('done', 'sale', 'long-gone', 'transaction', 'tenant-id', '{}', '${at}', 'synced', 'done'),
             ('open', 'sale', 'sale', 'transaction', 'tenant-id', '{"clientId":"sale"}', '${at}', 'pending', 'open');
  `);
  old.close();

  const { sqliteIn } = await import("../../test/sqlite");
  vi.doMock("expo-sqlite", () => sqliteIn(folder));
  const { openTenantDatabase } = await import("@/lib/offline/db");
  const { setConfirmedBalance } = await import("@/lib/offline/ledger");
  const db = await openTenantDatabase("shop");
  expect(await db.all("SELECT id, tenant_id FROM sync_queue")).toMatchObject([{ id: "open", tenant_id: "shop" }]);
  expect(await db.all("SELECT id, operation_id FROM payments")).toMatchObject([{ id: "waiting", operation_id: "open" }]);
  expect(await db.all("SELECT id, operation_id FROM stock_movements")).toMatchObject([{ id: "waiting", operation_id: "open" }]);
  expect(await db.get("SELECT cursor, device_id FROM sync_metadata")).toMatchObject({ cursor: null, device_id: "device" });
  // The next pull reports the server's count, and only the sale still waiting is taken from it.
  await setConfirmedBalance(db, "soap", "shop", 10, null);
  expect(await db.get("SELECT qty, confirmed_qty FROM inventory_balances")).toMatchObject({ qty: 9, confirmed_qty: 10 });
});
