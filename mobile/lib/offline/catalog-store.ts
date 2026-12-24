import type {
  CompanySettings,
  Entitlements,
  Person,
  PersonInput,
  PersonRole,
  Product,
  Warehouse,
  WarehouseInput,
} from "@/lib/api";
import { asBool, asNumber, asText, nowIso, requireDatabase } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement, ensureBalance, setConfirmedBalance } from "@/lib/offline/ledger";
import { parseJson } from "@/lib/offline/map";
import { round2 } from "@/lib/offline/money";
import { enqueueOperation } from "@/lib/offline/queue";

export type ProductWrite = {
  name: string;
  code: string;
  unit: string;
  purchaseUnit?: string;
  salesUnit?: string;
  discount?: string | number;
  orderTax?: string | number;
  taxType?: string;
  cost: string | number;
  price: string | number;
  warehouseId: string;
  initialQty?: string | number;
  category?: string;
  brand?: string;
  genericName?: string;
  stockAlert?: string | number | null;
};

export async function listWarehouses(): Promise<Warehouse[]> {
  const { db, session } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    "SELECT * FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at ASC",
    [session.tenantId],
  );
  return rows.map(toWarehouse);
}

export async function saveWarehouse(body: WarehouseInput, id?: string): Promise<Warehouse> {
  const { db, session } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Warehouse name is required");
  const stamped = nowIso();
  if (id) {
    const current = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
    if (!current) throw new Error("Warehouse not found");
    await db.run(
      `UPDATE warehouses SET name = ?, phone = ?, email = ?, country = ?, city = ?, zip_code = ?, updated_at = ?, sync_status = 'pending', version = version + 1
       WHERE id = ?`,
      [name, empty(body.phone), empty(body.email), empty(body.country), empty(body.city), empty(body.zipCode), stamped, String(current.id)],
    );
    await enqueueOperation(db, {
      entityType: "warehouse",
      entityId: String(current.id),
      operationType: "update",
      tenantId: session.tenantId,
      payload: { ...body, id: current.server_id || current.id },
    });
    return toWarehouse((await db.get<SqlRow>("SELECT * FROM warehouses WHERE id = ?", [String(current.id)]))!);
  }
  const localId = uuidv7();
  await db.run(
    `INSERT INTO warehouses (id, tenant_id, server_id, name, phone, email, country, city, zip_code, created_at, updated_at, sync_status, version)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1)`,
    [localId, session.tenantId, name, empty(body.phone), empty(body.email), empty(body.country), empty(body.city), empty(body.zipCode), stamped, stamped],
  );
  await enqueueOperation(db, {
    entityType: "warehouse",
    entityId: localId,
    operationType: "create",
    tenantId: session.tenantId,
    payload: { ...body, clientId: localId },
  });
  return toWarehouse((await db.get<SqlRow>("SELECT * FROM warehouses WHERE id = ?", [localId]))!);
}

export async function removeWarehouse(id: string) {
  const { db, session } = await requireDatabase();
  const current = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
  if (!current) throw new Error("Warehouse not found");
  await db.run("UPDATE warehouses SET deleted_at = ?, sync_status = 'pending' WHERE id = ?", [nowIso(), String(current.id)]);
  await enqueueOperation(db, {
    entityType: "warehouse",
    entityId: String(current.id),
    operationType: "delete",
    tenantId: session.tenantId,
    payload: { id: current.server_id || current.id },
    dependsOn: current.server_id ? [] : [String(current.id)],
  });
  return { deleted: true };
}

export async function listUnits() {
  const { db, session } = await requireDatabase();
  const rows = await db.all<SqlRow>("SELECT * FROM units WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name ASC", [session.tenantId]);
  return rows.map((row) => ({ id: String(row.id), name: String(row.name), shortName: String(row.short_name) }));
}

export async function listProducts(query?: { search?: string; limit?: number; offset?: number }): Promise<Product[]> {
  const { db, session } = await requireDatabase();
  const search = query?.search?.trim().toLowerCase();
  const limit = query?.limit ?? 5000;
  const offset = query?.offset ?? 0;
  const rows = search
    ? await db.all<SqlRow>(
        `SELECT * FROM products WHERE tenant_id = ? AND deleted_at IS NULL
         AND (LOWER(name) LIKE ? OR LOWER(code) LIKE ? OR LOWER(IFNULL(generic_name, '')) LIKE ?)
         ORDER BY name ASC LIMIT ? OFFSET ?`,
        [session.tenantId, `%${search}%`, `%${search}%`, `%${search}%`, limit, offset],
      )
    : await db.all<SqlRow>(
        "SELECT * FROM products WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name ASC LIMIT ? OFFSET ?",
        [session.tenantId, limit, offset],
      );
  const warehouses = await db.all<SqlRow>("SELECT * FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  const balances = await db.all<SqlRow>("SELECT * FROM inventory_balances WHERE tenant_id = ?", [session.tenantId]);
  return rows.map((row) => toProduct(row, warehouses, balances));
}

export async function getLocalProduct(id: string): Promise<Product> {
  const { db } = await requireDatabase();
  const row = await db.get<SqlRow>("SELECT id FROM products WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
  if (!row) throw new Error("Product not found");
  const products = await listProducts();
  const product = products.find((item) => item.id === String(row.id));
  if (!product) throw new Error("Product not found");
  return product;
}

export async function findProductByBarcode(code: string): Promise<Product | null> {
  const { db, session } = await requireDatabase();
  const needle = code.trim().toLowerCase();
  if (!needle) return null;
  const row = await db.get<SqlRow>(
    "SELECT * FROM products WHERE tenant_id = ? AND deleted_at IS NULL AND LOWER(code) = ? LIMIT 1",
    [session.tenantId, needle],
  );
  if (!row) return null;
  return getLocalProduct(String(row.id));
}

export async function listBatches(productId: string, warehouseId?: string) {
  const { db, session } = await requireDatabase();
  const rows = warehouseId
    ? await db.all<SqlRow>(
        "SELECT * FROM batches WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ? AND deleted_at IS NULL ORDER BY expiry_date ASC",
        [session.tenantId, productId, warehouseId],
      )
    : await db.all<SqlRow>(
        "SELECT * FROM batches WHERE tenant_id = ? AND product_id = ? AND deleted_at IS NULL ORDER BY expiry_date ASC",
        [session.tenantId, productId],
      );
  return rows.map((row) => ({
    id: String(row.id),
    productId: String(row.product_id),
    warehouseId: String(row.warehouse_id),
    batchNo: asText(row.batch_no),
    expiryDate: asText(row.expiry_date),
    qty: asNumber(row.qty),
  }));
}

export async function createLocalProduct(body: ProductWrite): Promise<Product> {
  const { db, session } = await requireDatabase();
  const name = body.name.trim();
  const code = body.code.trim();
  if (!name) throw new Error("Name is required");
  if (!code) throw new Error("Code is required");
  const duplicate = await db.get<SqlRow>(
    "SELECT id FROM products WHERE tenant_id = ? AND deleted_at IS NULL AND LOWER(code) = ?",
    [session.tenantId, code.toLowerCase()],
  );
  if (duplicate) throw new Error("A product with this code already exists");
  const warehouse = await db.get<SqlRow>("SELECT id FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [
    body.warehouseId,
    body.warehouseId,
  ]);
  if (!warehouse) throw new Error("Choose a warehouse");
  const stamped = nowIso();
  const id = uuidv7();
  const qty = round2(Number(body.initialQty ?? 0) || 0);
  await db.transaction(async () => {
    await db.run(
      `INSERT INTO products (
        id, tenant_id, server_id, name, generic_name, code, cost, price, unit, purchase_unit, sales_unit, discount, order_tax, tax_type,
        warehouse_id, category, brand, stock_alert, created_at, updated_at, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        session.tenantId,
        name,
        empty(body.genericName),
        code,
        round2(Number(body.cost) || 0),
        round2(Number(body.price) || 0),
        body.unit.trim() || "pc",
        empty(body.purchaseUnit) ?? body.unit,
        empty(body.salesUnit) ?? body.unit,
        round2(Number(body.discount) || 0),
        round2(Number(body.orderTax) || 0),
        body.taxType === "inclusive" ? "inclusive" : "exclusive",
        String(warehouse.id),
        empty(body.category),
        empty(body.brand),
        body.stockAlert == null || body.stockAlert === "" ? null : round2(Number(body.stockAlert)),
        stamped,
        stamped,
      ],
    );
    await ensureBalance(db, session.tenantId, id, String(warehouse.id));
    if (body.category?.trim()) await upsertCategory(db, session.tenantId, body.category.trim());
    if (qty > 0) {
      await applyMovement(db, {
        tenantId: session.tenantId,
        warehouseId: String(warehouse.id),
        lines: [{ productId: id, qty }],
        direction: 1,
        reason: "opening",
        sourceType: "product",
        sourceId: id,
        confirmation: "local",
        allowNegative: true,
      });
    }
    await enqueueOperation(db, {
      entityType: "product",
      entityId: id,
      operationType: "create",
      tenantId: session.tenantId,
      payload: { ...body, clientId: id, initialQty: String(qty) },
      dependsOn: warehouse.server_id ? [] : [String(warehouse.id)],
    });
  });
  return getLocalProduct(id);
}

export async function updateLocalProduct(id: string, body: Partial<ProductWrite>): Promise<Product> {
  const { db, session } = await requireDatabase();
  const current = await db.get<SqlRow>("SELECT * FROM products WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
  if (!current) throw new Error("Product not found");
  const stamped = nowIso();
  await db.run(
    `UPDATE products SET
      name = COALESCE(?, name), code = COALESCE(?, code), unit = COALESCE(?, unit),
      purchase_unit = COALESCE(?, purchase_unit), sales_unit = COALESCE(?, sales_unit),
      discount = COALESCE(?, discount), order_tax = COALESCE(?, order_tax), tax_type = COALESCE(?, tax_type),
      cost = COALESCE(?, cost), price = COALESCE(?, price), category = COALESCE(?, category), brand = COALESCE(?, brand),
      generic_name = COALESCE(?, generic_name), stock_alert = COALESCE(?, stock_alert),
      updated_at = ?, sync_status = 'pending', version = version + 1
     WHERE id = ?`,
    [
      body.name?.trim() || null,
      body.code?.trim() || null,
      body.unit?.trim() || null,
      body.purchaseUnit ?? null,
      body.salesUnit ?? null,
      body.discount == null ? null : round2(Number(body.discount)),
      body.orderTax == null ? null : round2(Number(body.orderTax)),
      body.taxType ?? null,
      body.cost == null ? null : round2(Number(body.cost)),
      body.price == null ? null : round2(Number(body.price)),
      body.category ?? null,
      body.brand ?? null,
      body.genericName ?? null,
      body.stockAlert == null || body.stockAlert === "" ? null : round2(Number(body.stockAlert)),
      stamped,
      String(current.id),
    ],
  );
  await enqueueOperation(db, {
    entityType: "product",
    entityId: String(current.id),
    operationType: "update",
    tenantId: session.tenantId,
    payload: { ...body, id: current.server_id || current.id },
    dependsOn: current.server_id ? [] : [String(current.id)],
  });
  return getLocalProduct(String(current.id));
}

export async function listPeople(role?: PersonRole): Promise<Person[]> {
  const { db, session } = await requireDatabase();
  const rows = role
    ? await db.all<SqlRow>("SELECT * FROM people WHERE tenant_id = ? AND deleted_at IS NULL AND role = ? ORDER BY name ASC", [
        session.tenantId,
        role,
      ])
    : await db.all<SqlRow>("SELECT * FROM people WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name ASC", [session.tenantId]);
  const warehouses = await db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  const sales = await db.all<SqlRow>("SELECT id, party_id, paid_amount, discount FROM sales WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  const purchases = await db.all<SqlRow>("SELECT id, party_id, paid_amount, discount FROM purchases WHERE tenant_id = ? AND deleted_at IS NULL", [
    session.tenantId,
  ]);
  const saleItems = await db.all<SqlRow>(
    `SELECT s.party_id as party_id, s.id as doc_id, s.discount as order_discount, s.paid_amount as paid_amount,
            i.qty as qty, i.unit_price as unit_price, i.discount as discount, i.tax as tax, i.tax_type as tax_type
     FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.tenant_id = ? AND s.deleted_at IS NULL`,
    [session.tenantId],
  );
  const purchaseItems = await db.all<SqlRow>(
    `SELECT s.party_id as party_id, s.id as doc_id, s.discount as order_discount, s.paid_amount as paid_amount,
            i.qty as qty, i.unit_price as unit_price, i.discount as discount, i.tax as tax, i.tax_type as tax_type
     FROM purchase_items i JOIN purchases s ON s.id = i.purchase_id WHERE s.tenant_id = ? AND s.deleted_at IS NULL`,
    [session.tenantId],
  );
  return rows.map((row) => toPerson(row, warehouses, row.role === "supplier" ? purchases : sales, row.role === "supplier" ? purchaseItems : saleItems));
}

export async function savePerson(body: PersonInput, id?: string): Promise<Person> {
  const { db, session } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Name is required");
  const stamped = nowIso();
  if (id) {
    const current = await db.get<SqlRow>("SELECT * FROM people WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
    if (!current) throw new Error("Person not found");
    await db.run(
      `UPDATE people SET name = ?, phone = ?, email = ?, telegram_username = ?, warehouse_id = ?, warehouse_ids = ?, all_warehouses = ?, permission_group_id = ?,
        updated_at = ?, sync_status = 'pending', version = version + 1 WHERE id = ?`,
      [
        name,
        empty(body.phone),
        empty(body.email),
        empty(body.telegramUsername),
        empty(body.warehouseId),
        JSON.stringify(body.warehouseIds ?? []),
        body.allWarehouses ? 1 : 0,
        empty(body.permissionGroupId),
        stamped,
        String(current.id),
      ],
    );
    await enqueueOperation(db, {
      entityType: "person",
      entityId: String(current.id),
      operationType: "update",
      tenantId: session.tenantId,
      payload: { ...body, id: current.server_id || current.id },
    });
    return (await listPeople()).find((person) => person.id === String(current.id))!;
  }
  const localId = uuidv7();
  await db.run(
    `INSERT INTO people (
      id, tenant_id, server_id, role, name, phone, email, telegram_username, warehouse_id, warehouse_ids, all_warehouses, permission_group_id, owner,
      created_at, updated_at, sync_status, version
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', 1)`,
    [
      localId,
      session.tenantId,
      body.role,
      name,
      empty(body.phone),
      empty(body.email),
      empty(body.telegramUsername),
      empty(body.warehouseId),
      JSON.stringify(body.warehouseIds ?? []),
      body.allWarehouses ? 1 : 0,
      empty(body.permissionGroupId),
      stamped,
      stamped,
    ],
  );
  await enqueueOperation(db, {
    entityType: "person",
    entityId: localId,
    operationType: "create",
    tenantId: session.tenantId,
    payload: { ...body, clientId: localId },
  });
  return (await listPeople()).find((person) => person.id === localId)!;
}

export async function removePerson(id: string) {
  const { db, session } = await requireDatabase();
  const current = await db.get<SqlRow>("SELECT * FROM people WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
  if (!current) throw new Error("Person not found");
  if (asBool(current.owner)) throw new Error("The owner account cannot be changed");
  await db.run("UPDATE people SET deleted_at = ?, sync_status = 'pending' WHERE id = ?", [nowIso(), String(current.id)]);
  await enqueueOperation(db, {
    entityType: "person",
    entityId: String(current.id),
    operationType: "delete",
    tenantId: session.tenantId,
    payload: { id: current.server_id || current.id },
  });
  return { deleted: true };
}

export async function readCompanySettings(): Promise<CompanySettings> {
  const { db, session } = await requireDatabase();
  const row = await db.get<{ payload: string }>("SELECT payload FROM company_settings WHERE tenant_id = ?", [session.tenantId]);
  if (!row) {
    return {
      company: "",
      phone: "",
      email: "",
      address: "",
      taxDiscountEnabled: true,
      allowNegativeSale: false,
      defaultCustomerId: null,
      defaultWarehouseId: null,
    };
  }
  return parseJson<CompanySettings>(row.payload, {
    company: "",
    phone: "",
    email: "",
    address: "",
    taxDiscountEnabled: true,
    allowNegativeSale: false,
    defaultCustomerId: null,
    defaultWarehouseId: null,
  });
}

export async function writeCompanySettings(body: CompanySettings) {
  const { db, session } = await requireDatabase();
  await db.run(
    "INSERT OR REPLACE INTO company_settings (tenant_id, payload, updated_at, sync_status) VALUES (?, ?, ?, 'pending')",
    [session.tenantId, JSON.stringify(body), nowIso()],
  );
  await enqueueOperation(db, {
    entityType: "settings",
    entityId: session.tenantId,
    operationType: "update",
    tenantId: session.tenantId,
    payload: body,
  });
  return body;
}

export async function readEntitlements(): Promise<Entitlements> {
  const { db, session } = await requireDatabase();
  const row = await db.get<{ payload: string }>("SELECT payload FROM entitlements_cache WHERE tenant_id = ?", [session.tenantId]);
  if (row) return parseJson<Entitlements>(row.payload, openEntitlements());
  return openEntitlements();
}

export async function cacheEntitlements(payload: Entitlements) {
  const { db, session } = await requireDatabase();
  await db.run("INSERT OR REPLACE INTO entitlements_cache (tenant_id, payload, updated_at) VALUES (?, ?, ?)", [
    session.tenantId,
    JSON.stringify(payload),
    nowIso(),
  ]);
}

export async function upsertCatalogFromServer(db: OfflineDatabase, tenantId: string, snapshot: Record<string, unknown>) {
  const stamped = nowIso();
  for (const warehouse of asArray(snapshot.warehouses)) {
    await upsertWarehouse(db, tenantId, warehouse, stamped);
  }
  for (const unit of asArray(snapshot.units)) {
    if (await keepLocal(db, "units", String(unit.id))) continue;
    await db.run(
      `INSERT OR REPLACE INTO units (id, tenant_id, server_id, name, short_name, created_at, updated_at, sync_status, version, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'synced', 1, NULL)`,
      [String(unit.id), tenantId, String(unit.id), String(unit.name ?? ""), String(unit.shortName ?? unit.name ?? ""), stamped, stamped],
    );
  }
  for (const person of asArray(snapshot.people)) {
    await upsertPerson(db, tenantId, person, stamped);
  }
  for (const bank of asArray(snapshot.banks)) {
    if (await keepLocal(db, "banks", String(bank.id))) continue;
    await db.run(
      `INSERT OR REPLACE INTO banks (id, tenant_id, server_id, name, account_number, kind, opening_balance, created_at, updated_at, sync_status, version, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 1, NULL)`,
      [
        await existingOr(db, "banks", String(bank.id)),
        tenantId,
        String(bank.id),
        String(bank.name ?? ""),
        bank.accountNumber == null ? null : String(bank.accountNumber),
        bank.kind === "cash" ? "cash" : "bank",
        asNumber(bank.openingBalance),
        stamped,
        stamped,
      ],
    );
  }
  for (const product of asArray(snapshot.products)) {
    await upsertProduct(db, tenantId, product, stamped);
  }
  if (snapshot.settings) {
    await db.run("INSERT OR REPLACE INTO company_settings (tenant_id, payload, updated_at, sync_status) VALUES (?, ?, ?, 'synced')", [
      tenantId,
      JSON.stringify(snapshot.settings),
      stamped,
    ]);
  }
  if (snapshot.entitlements) {
    await db.run("INSERT OR REPLACE INTO entitlements_cache (tenant_id, payload, updated_at) VALUES (?, ?, ?)", [
      tenantId,
      JSON.stringify(snapshot.entitlements),
      stamped,
    ]);
  }
}

async function upsertWarehouse(db: OfflineDatabase, tenantId: string, warehouse: Record<string, unknown>, stamped: string) {
  if (await keepLocal(db, "warehouses", String(warehouse.id))) return;
  const id = await existingOr(db, "warehouses", String(warehouse.id));
  await db.run(
    `INSERT OR REPLACE INTO warehouses (id, tenant_id, server_id, name, phone, email, country, city, zip_code, created_at, updated_at, sync_status, version, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM warehouses WHERE id = ?), ?), ?, 'synced', 1, NULL)`,
    [
      id,
      tenantId,
      String(warehouse.id),
      String(warehouse.name ?? ""),
      warehouse.phone == null ? null : String(warehouse.phone),
      warehouse.email == null ? null : String(warehouse.email),
      warehouse.country == null ? null : String(warehouse.country),
      warehouse.city == null ? null : String(warehouse.city),
      warehouse.zipCode == null ? null : String(warehouse.zipCode),
      id,
      stamped,
      stamped,
    ],
  );
}

async function upsertPerson(db: OfflineDatabase, tenantId: string, person: Record<string, unknown>, stamped: string) {
  if (await keepLocal(db, "people", String(person.id))) return;
  const id = await existingOr(db, "people", String(person.id));
  await db.run(
    `INSERT OR REPLACE INTO people (
      id, tenant_id, server_id, role, name, phone, email, telegram_username, warehouse_id, warehouse_ids, all_warehouses, permission_group_id, owner,
      created_at, updated_at, sync_status, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM people WHERE id = ?), ?), ?, 'synced', 1, NULL)`,
    [
      id,
      tenantId,
      String(person.id),
      String(person.role ?? "customer"),
      String(person.name ?? ""),
      person.phone == null ? null : String(person.phone),
      person.email == null ? null : String(person.email),
      person.telegramUsername == null ? null : String(person.telegramUsername),
      person.warehouseId == null ? null : String(person.warehouseId),
      JSON.stringify(person.warehouseIds ?? []),
      person.allWarehouses ? 1 : 0,
      person.permissionGroupId == null ? null : String(person.permissionGroupId),
      person.owner ? 1 : 0,
      id,
      stamped,
      stamped,
    ],
  );
}

async function upsertProduct(db: OfflineDatabase, tenantId: string, product: Record<string, unknown>, stamped: string) {
  if (await keepLocal(db, "products", String(product.id))) return;
  const id = await existingOr(db, "products", String(product.id));
  await db.run(
    `INSERT OR REPLACE INTO products (
      id, tenant_id, server_id, name, generic_name, code, cost, price, unit, purchase_unit, sales_unit, discount, order_tax, tax_type,
      warehouse_id, category, brand, model, barcode_symbology, featured, has_commission, commission_type, commission_value, note, stock_alert,
      image_url, image_urls, created_at, updated_at, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM products WHERE id = ?), ?), ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      String(product.id),
      String(product.name ?? ""),
      product.genericName == null ? null : String(product.genericName),
      String(product.code ?? ""),
      asNumber(product.cost),
      asNumber(product.price),
      String(product.unit ?? "pc"),
      product.purchaseUnit == null ? null : String(product.purchaseUnit),
      product.salesUnit == null ? null : String(product.salesUnit),
      asNumber(product.discount),
      asNumber(product.orderTax),
      product.taxType === "inclusive" ? "inclusive" : "exclusive",
      String(product.warehouseId ?? ""),
      product.category == null ? null : String(product.category),
      product.brand == null ? null : String(product.brand),
      product.model == null ? null : String(product.model),
      product.barcodeSymbology == null ? null : String(product.barcodeSymbology),
      product.featured ? 1 : 0,
      product.hasCommission ? 1 : 0,
      product.commissionType == null ? null : String(product.commissionType),
      product.commissionValue == null ? null : asNumber(product.commissionValue),
      product.note == null ? null : String(product.note),
      product.stockAlert == null ? null : asNumber(product.stockAlert),
      product.imageUrl == null ? null : String(product.imageUrl),
      JSON.stringify(product.imageUrls ?? []),
      id,
      String(product.createdAt ?? stamped),
      String(product.updatedAt ?? stamped),
    ],
  );
  if (product.category) await upsertCategory(db, tenantId, String(product.category));
  const stocks = Array.isArray(product.stocks) ? (product.stocks as Record<string, unknown>[]) : [];
  for (const stock of stocks) {
    if (!stock.tracked && stock.qty == null) continue;
    await setConfirmedBalance(
      db,
      tenantId,
      id,
      String(stock.warehouseId),
      asNumber(stock.qty),
      stock.stockAlert == null ? null : asNumber(stock.stockAlert),
    );
  }
}

async function upsertCategory(db: OfflineDatabase, tenantId: string, name: string) {
  const existing = await db.get<SqlRow>("SELECT id FROM categories WHERE tenant_id = ? AND LOWER(name) = ?", [tenantId, name.toLowerCase()]);
  if (existing) return;
  const stamped = nowIso();
  await db.run(
    `INSERT INTO categories (id, tenant_id, server_id, name, created_at, updated_at, sync_status, version)
     VALUES (?, ?, NULL, ?, ?, ?, 'synced', 1)`,
    [uuidv7(), tenantId, name, stamped, stamped],
  );
}

async function existingOr(db: OfflineDatabase, table: string, serverId: string) {
  const row = await db.get<{ id: string }>(`SELECT id FROM ${table} WHERE id = ? OR server_id = ?`, [serverId, serverId]);
  return row?.id ?? serverId;
}

async function keepLocal(db: OfflineDatabase, table: string, serverId: string) {
  const row = await db.get<{ sync_status: string | null }>(`SELECT sync_status FROM ${table} WHERE id = ? OR server_id = ?`, [serverId, serverId]);
  return Boolean(row?.sync_status && row.sync_status !== "synced");
}

function toWarehouse(row: SqlRow): Warehouse {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: asText(row.phone),
    email: asText(row.email),
    country: asText(row.country),
    city: asText(row.city),
    zipCode: asText(row.zip_code),
  };
}

function toProduct(row: SqlRow, warehouses: SqlRow[], balances: SqlRow[]): Product {
  const own = balances.filter((item) => String(item.product_id) === String(row.id));
  const stocks = warehouses.map((warehouse) => {
    const line = own.find((item) => String(item.warehouse_id) === String(warehouse.id));
    return {
      warehouseId: String(warehouse.id),
      warehouseName: String(warehouse.name),
      qty: line ? asNumber(line.qty) : 0,
      confirmedQty: line ? asNumber(line.confirmed_qty) : 0,
      tracked: Boolean(line),
      stockAlert: line?.stock_alert == null ? null : asNumber(line.stock_alert),
    };
  });
  const totalQty = round2(own.reduce((sum, line) => sum + asNumber(line.qty), 0));
  const warehouse = warehouses.find((item) => String(item.id) === String(row.warehouse_id));
  return {
    id: String(row.id),
    name: String(row.name),
    genericName: asText(row.generic_name),
    code: String(row.code),
    cost: asNumber(row.cost),
    price: asNumber(row.price),
    unit: String(row.unit),
    purchaseUnit: asText(row.purchase_unit) ?? String(row.unit),
    salesUnit: asText(row.sales_unit) ?? String(row.unit),
    discount: asNumber(row.discount),
    orderTax: asNumber(row.order_tax),
    taxType: row.tax_type === "inclusive" ? "inclusive" : "exclusive",
    category: asText(row.category),
    brand: asText(row.brand),
    stockAlert: row.stock_alert == null ? null : asNumber(row.stock_alert),
    imageUrl: asText(row.image_url),
    imageUrls: parseJson<string[]>(row.image_urls, []),
    model: asText(row.model),
    barcodeSymbology: asText(row.barcode_symbology),
    featured: asBool(row.featured),
    hasCommission: asBool(row.has_commission),
    commissionType: row.commission_type === "percent" || row.commission_type === "fixed" ? row.commission_type : null,
    commissionValue: row.commission_value == null ? null : asNumber(row.commission_value),
    note: asText(row.note),
    warehouseId: String(row.warehouse_id),
    warehouseName: warehouse ? String(warehouse.name) : "Unknown",
    totalQty,
    stocks,
  };
}

function toPerson(row: SqlRow, warehouses: SqlRow[], documents: SqlRow[], items: SqlRow[]): Person {
  const partyId = String(row.id);
  const computedDue = round2(computeDue(partyId, documents, items));
  const warehouseIds = parseJson<string[]>(row.warehouse_ids, []);
  const names = warehouseIds
    .map((id) => warehouses.find((warehouse) => String(warehouse.id) === id)?.name)
    .filter((name): name is string => Boolean(name));
  return {
    id: partyId,
    role: String(row.role) as PersonRole,
    name: String(row.name),
    phone: asText(row.phone),
    email: asText(row.email),
    telegramUsername: asText(row.telegram_username),
    due: computedDue,
    returnDue: 0,
    allWarehouses: asBool(row.all_warehouses),
    warehouseIds,
    warehouseId: asText(row.warehouse_id),
    warehouseName: asBool(row.all_warehouses) ? "All warehouses" : names.join(", ") || null,
    permissionGroupId: asText(row.permission_group_id),
    owner: asBool(row.owner),
  };
}

function computeDue(partyId: string, documents: SqlRow[], items: SqlRow[]) {
  return documents
    .filter((document) => String(document.party_id) === partyId)
    .reduce((sum, document) => {
      const lines = items.filter((item) => String(item.doc_id) === String(document.id));
      const subtotal = lines.reduce((lineSum, line) => {
        const net = round2(asNumber(line.qty) * asNumber(line.unit_price) - asNumber(line.discount));
        const tax = asNumber(line.tax);
        return lineSum + (line.tax_type === "inclusive" ? net : net + tax);
      }, 0);
      const grandTotal = round2(subtotal - asNumber(document.discount));
      return sum + Math.max(round2(grandTotal - asNumber(document.paid_amount)), 0);
    }, 0);
}

function empty(value: string | null | undefined) {
  const text = value?.trim();
  return text ? text : null;
}

function asArray(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function openEntitlements(): Entitlements {
  return {
    restricted: false,
    packageName: null,
    status: null,
    expiresAt: null,
    expired: false,
    modules: [],
    maxProducts: null,
    maxWarehouses: null,
  };
}

export { setConfirmedBalance };
