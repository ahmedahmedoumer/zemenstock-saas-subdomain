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
import { asBool, asNumber, asText, emptyToNull, groupRows, nowIso, parseJson, requireDatabase } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow, SqlValue } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement } from "@/lib/offline/ledger";
import { round2 } from "@/lib/offline/money";
import { assertNotWaitedOn, enqueueOperation, forgetUnsent } from "@/lib/offline/queue";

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
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>("SELECT * FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, name ASC", [db.slug]);
  return rows.map(toWarehouse);
}

export async function saveWarehouse(body: WarehouseInput, id?: string): Promise<Warehouse> {
  const { db } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Warehouse name is required");
  const stamped = nowIso();
  const values = [name, ...[body.phone, body.email, body.country, body.city, body.zipCode].map(emptyToNull)];
  const localId = await db.transaction(async (tx) => {
    if (!id) {
      const created = uuidv7();
      await tx.run(
        `INSERT INTO warehouses (id, tenant_id, server_id, name, phone, email, country, city, zip_code, created_at, updated_at, sync_status, version)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1)`,
        [created, tx.slug, ...values, stamped, stamped],
      );
      await enqueueOperation(tx, {
        id: uuidv7(),
        entityType: "warehouse",
        entityId: created,
        operationType: "create",
        payload: { ...body, clientId: created },
      });
      return created;
    }
    const current = await findLive(tx, "warehouses", id, "Warehouse not found");
    await tx.run(
      `UPDATE warehouses SET name = ?, phone = ?, email = ?, country = ?, city = ?, zip_code = ?, updated_at = ?, sync_status = 'pending', version = version + 1
       WHERE id = ?`,
      [...values, stamped, current.id],
    );
    await enqueueOperation(tx, {
      id: uuidv7(),
      entityType: "warehouse",
      entityId: String(current.id),
      operationType: "update",
      payload: { ...body, id: current.id, base: toWarehouse(current) },
    });
    return String(current.id);
  });
  return toWarehouse((await db.get<SqlRow>("SELECT * FROM warehouses WHERE id = ?", [localId]))!);
}

export async function removeWarehouse(id: string) {
  return removeRecord("warehouse", "warehouses", id, "Warehouse not found");
}

/** Deletes a warehouse or person here and queues it for the server. */
async function removeRecord(entityType: "warehouse" | "person", table: "warehouses" | "people", id: string, missing: string) {
  const { db } = await requireDatabase();
  await db.transaction(async (tx) => {
    const current = await findLive(tx, table, id, missing);
    if (asBool(current.owner)) throw new Error("The owner account cannot be changed");
    const localId = String(current.id);
    await assertNotWaitedOn(tx, localId);
    if (await forgetUnsent(tx, localId)) return;
    await tx.run(`UPDATE ${table} SET deleted_at = ?, sync_status = 'pending' WHERE id = ?`, [nowIso(), localId]);
    await enqueueOperation(tx, { id: uuidv7(), entityType, entityId: localId, operationType: "delete", payload: { id: localId } });
  });
  return { deleted: true };
}

async function findLive(db: OfflineDatabase, table: string, id: string, missing: string) {
  const row = await db.get<SqlRow>(`SELECT * FROM ${table} WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL`, [id, id]);
  if (!row) throw new Error(missing);
  return row;
}

export async function listUnits() {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>("SELECT * FROM units WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name ASC", [db.slug]);
  return rows.map((row) => ({ id: String(row.id), name: String(row.name), shortName: String(row.short_name) }));
}

export async function listProducts(): Promise<Product[]> {
  return readProducts("", []);
}

export async function getLocalProduct(id: string): Promise<Product> {
  const [product] = await readProducts(" AND (id = ? OR server_id = ?)", [id, id]);
  if (!product) throw new Error("Product not found");
  return product;
}

export async function findProductByBarcode(code: string): Promise<Product | null> {
  const needle = code.trim();
  if (!needle) return null;
  const [product] = await readProducts(" AND code = ? COLLATE NOCASE", [needle]);
  return product ?? null;
}

async function readProducts(filter: string, params: SqlValue[]): Promise<Product[]> {
  const { db } = await requireDatabase();
  const where = `tenant_id = ? AND deleted_at IS NULL${filter}`;
  const [rows, warehouses, balances] = await Promise.all([
    db.all<SqlRow>(`SELECT * FROM products WHERE ${where} ORDER BY name ASC`, [db.slug, ...params]),
    db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, name ASC", [db.slug]),
    db.all<SqlRow>(
      filter
        ? `SELECT * FROM inventory_balances WHERE product_id IN (SELECT id FROM products WHERE ${where})`
        : "SELECT * FROM inventory_balances WHERE tenant_id = ?",
      [db.slug, ...params],
    ),
  ]);
  const balancesOf = groupRows(balances, "product_id");
  return rows.map((row) => toProduct(row, warehouses, balancesOf.get(String(row.id)) ?? []));
}

export async function listBatches(productId: string, warehouseId?: string) {
  const { db } = await requireDatabase();
  const rows = warehouseId
    ? await db.all<SqlRow>(
        "SELECT * FROM batches WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ? AND deleted_at IS NULL ORDER BY expiry_date ASC",
        [db.slug, productId, warehouseId],
      )
    : await db.all<SqlRow>(
        "SELECT * FROM batches WHERE tenant_id = ? AND product_id = ? AND deleted_at IS NULL ORDER BY expiry_date ASC",
        [db.slug, productId],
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

/** Every stock has these two, and the server uses them for a product that names none. */
export const GENERAL_CATEGORY = "General Category";
export const GENERAL_BRAND = "General Brand";

export async function createLocalProduct(body: ProductWrite): Promise<Product> {
  const { db } = await requireDatabase();
  const name = body.name.trim();
  const code = body.code.trim();
  if (!name) throw new Error("Name is required");
  if (!code) throw new Error("Code is required");
  const qty = round2(Number(body.initialQty ?? 0) || 0);
  const id = uuidv7();
  const operationId = uuidv7();
  await db.transaction(async (tx) => {
    if (await tx.get("SELECT id FROM products WHERE deleted_at IS NULL AND code = ? COLLATE NOCASE", [code])) {
      throw new Error("A product with this code already exists");
    }
    const warehouse = await tx.get<{ id: string }>("SELECT id FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [
      body.warehouseId,
      body.warehouseId,
    ]);
    if (!warehouse) throw new Error("Choose a warehouse");
    const stamped = nowIso();
    await tx.run(
      `INSERT INTO products (
        id, tenant_id, server_id, name, generic_name, code, cost, price, unit, purchase_unit, sales_unit, discount, order_tax, tax_type,
        warehouse_id, category, brand, stock_alert, created_at, updated_at, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        tx.slug,
        name,
        emptyToNull(body.genericName),
        code,
        round2(Number(body.cost) || 0),
        round2(Number(body.price) || 0),
        body.unit.trim() || "pcs",
        emptyToNull(body.purchaseUnit) ?? body.unit,
        emptyToNull(body.salesUnit) ?? body.unit,
        round2(Number(body.discount) || 0),
        round2(Number(body.orderTax) || 0),
        body.taxType === "inclusive" ? "inclusive" : "exclusive",
        warehouse.id,
        emptyToNull(body.category) ?? GENERAL_CATEGORY,
        emptyToNull(body.brand) ?? GENERAL_BRAND,
        body.stockAlert == null || body.stockAlert === "" ? null : round2(Number(body.stockAlert)),
        stamped,
        stamped,
      ],
    );
    if (qty > 0) {
      await applyMovement(tx, {
        operationId,
        warehouseId: warehouse.id,
        lines: [{ productId: id, qty }],
        direction: 1,
        reason: "opening",
        allowNegative: true,
      });
    }
    await enqueueOperation(tx, {
      id: operationId,
      entityType: "product",
      entityId: id,
      operationType: "create",
      payload: { ...body, clientId: id, initialQty: String(qty) },
      dependsOn: [warehouse.id],
    });
  });
  return getLocalProduct(id);
}

export async function listPeople(role?: PersonRole): Promise<Person[]> {
  return readPeople(role ? " AND role = ?" : "", role ? [role] : []);
}

async function getPerson(id: string) {
  const [person] = await readPeople(" AND id = ?", [id]);
  if (!person) throw new Error("Person not found");
  return person;
}

async function readPeople(filter: string, params: SqlValue[]): Promise<Person[]> {
  const { db } = await requireDatabase();
  const [rows, warehouses, customers, suppliers] = await Promise.all([
    db.all<SqlRow>(`SELECT * FROM people WHERE tenant_id = ? AND deleted_at IS NULL${filter} ORDER BY name ASC`, [db.slug, ...params]),
    db.all<{ id: string; name: string }>("SELECT id, name FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL", [db.slug]),
    readDues(db, "sales", "sale_items", "sale_id"),
    readDues(db, "purchases", "purchase_items", "purchase_id"),
  ]);
  const names = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse.name]));
  return rows.map((row) => toPerson(row, names, (row.role === "supplier" ? suppliers : customers).get(String(row.id)) ?? 0));
}

/** What each customer or supplier still owes or is owed, over all their documents. */
async function readDues(db: OfflineDatabase, documents: string, items: string, key: string) {
  const rows = await db.all<{ party_id: string; due: number }>(
    `SELECT d.party_id as party_id, SUM(MAX(ROUND(l.total - d.discount - d.paid_amount, 2), 0)) as due
     FROM ${documents} d JOIN (
       SELECT ${key} as id, SUM(ROUND(qty * unit_price - discount, 2) + CASE WHEN tax_type = 'inclusive' THEN 0 ELSE MAX(tax, 0) END) as total
       FROM ${items} GROUP BY ${key}
     ) l ON l.id = d.id
     WHERE d.tenant_id = ? AND d.deleted_at IS NULL AND d.payment_status <> 'paid' GROUP BY d.party_id`,
    [db.slug],
  );
  return new Map(rows.map((row) => [row.party_id, round2(asNumber(row.due))]));
}

export async function savePerson(body: PersonInput, id?: string): Promise<Person> {
  const { db } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Name is required");
  const stamped = nowIso();
  const values: SqlValue[] = [
    name,
    emptyToNull(body.phone),
    emptyToNull(body.email),
    emptyToNull(body.telegramUsername),
    emptyToNull(body.warehouseId),
    JSON.stringify(body.warehouseIds ?? []),
    body.allWarehouses ? 1 : 0,
    emptyToNull(body.permissionGroupId),
  ];
  const dependsOn = [body.warehouseId, ...(body.warehouseIds ?? [])];
  const localId = await db.transaction(async (tx) => {
    if (!id) {
      const created = uuidv7();
      await tx.run(
        `INSERT INTO people (
          id, tenant_id, server_id, role, name, phone, email, telegram_username, warehouse_id, warehouse_ids, all_warehouses, permission_group_id, owner,
          created_at, updated_at, sync_status, version
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', 1)`,
        [created, tx.slug, body.role, ...values, stamped, stamped],
      );
      await enqueueOperation(tx, {
        id: uuidv7(),
        entityType: "person",
        entityId: created,
        operationType: "create",
        payload: { ...body, clientId: created },
        dependsOn,
      });
      return created;
    }
    const current = await findLive(tx, "people", id, "Person not found");
    const before = toPerson(current, new Map(), 0);
    await tx.run(
      `UPDATE people SET name = ?, phone = ?, email = ?, telegram_username = ?, warehouse_id = ?, warehouse_ids = ?, all_warehouses = ?, permission_group_id = ?,
        updated_at = ?, sync_status = 'pending', version = version + 1 WHERE id = ?`,
      [...values, stamped, current.id],
    );
    await enqueueOperation(tx, {
      id: uuidv7(),
      entityType: "person",
      entityId: String(current.id),
      operationType: "update",
      payload: {
        ...body,
        role: String(current.role),
        id: current.id,
        base: {
          name: before.name,
          role: before.role,
          phone: before.phone,
          email: before.email,
          telegramUsername: before.telegramUsername,
          warehouseId: before.warehouseId,
          warehouseIds: before.warehouseIds,
          allWarehouses: before.allWarehouses,
          permissionGroupId: before.permissionGroupId,
        },
      },
      dependsOn,
    });
    return String(current.id);
  });
  return getPerson(localId);
}

export async function removePerson(id: string) {
  return removeRecord("person", "people", id, "Person not found");
}

const BLANK_SETTINGS: CompanySettings = {
  company: "",
  phone: "",
  email: "",
  address: "",
  taxDiscountEnabled: true,
  allowNegativeSale: false,
  assistantEnabled: false,
  defaultCustomerId: null,
  defaultWarehouseId: null,
};

async function savedCompanySettings(): Promise<CompanySettings> {
  const { db } = await requireDatabase();
  const row = await db.get<{ payload: string }>("SELECT payload FROM company_settings WHERE tenant_id = ?", [db.slug]);
  return parseJson<CompanySettings>(row?.payload, BLANK_SETTINGS);
}

/** A new stock has not chosen a default warehouse yet. While it has only one, that is the one to use. */
export async function readCompanySettings(): Promise<CompanySettings> {
  const settings = await savedCompanySettings();
  if (settings.defaultWarehouseId) return settings;
  const { db } = await requireDatabase();
  const known = await db.all<{ id: string }>("SELECT id FROM warehouses WHERE tenant_id = ? AND deleted_at IS NULL LIMIT 2", [db.slug]);
  return known.length === 1 ? { ...settings, defaultWarehouseId: known[0].id } : settings;
}

export async function writeCompanySettings(body: CompanySettings) {
  const { db } = await requireDatabase();
  const base = await savedCompanySettings();
  await db.transaction(async (tx) => {
    await tx.run("INSERT OR REPLACE INTO company_settings (tenant_id, payload, updated_at, sync_status) VALUES (?, ?, ?, 'pending')", [
      tx.slug,
      JSON.stringify(body),
      nowIso(),
    ]);
    await enqueueOperation(tx, {
      id: uuidv7(),
      entityType: "settings",
      entityId: tx.slug,
      operationType: "update",
      payload: { ...body, base },
      dependsOn: [body.defaultCustomerId, body.defaultWarehouseId],
    });
  });
  return body;
}

export async function readEntitlements(): Promise<Entitlements> {
  const { db } = await requireDatabase();
  const row = await db.get<{ payload: string }>("SELECT payload FROM entitlements_cache WHERE tenant_id = ?", [db.slug]);
  if (row) return parseJson<Entitlements>(row.payload, openEntitlements());
  return openEntitlements();
}

export async function cacheEntitlements(payload: Entitlements) {
  const { db } = await requireDatabase();
  await db.run("INSERT OR REPLACE INTO entitlements_cache (tenant_id, payload, updated_at) VALUES (?, ?, ?)", [
    db.slug,
    JSON.stringify(payload),
    nowIso(),
  ]);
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
  const balanceIn = new Map(balances.map((line) => [String(line.warehouse_id), line]));
  const stocks = warehouses.map((warehouse) => {
    const line = balanceIn.get(String(warehouse.id));
    return {
      warehouseId: String(warehouse.id),
      warehouseName: String(warehouse.name),
      qty: asNumber(line?.qty),
      confirmedQty: asNumber(line?.confirmed_qty),
      tracked: Boolean(line),
      stockAlert: line?.stock_alert == null ? null : asNumber(line.stock_alert),
    };
  });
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
    warehouseName: stocks.find((stock) => stock.warehouseId === String(row.warehouse_id))?.warehouseName ?? "Unknown",
    totalQty: round2(balances.reduce((sum, line) => sum + asNumber(line.qty), 0)),
    stocks,
  };
}

function toPerson(row: SqlRow, warehouses: Map<string, string>, due: number): Person {
  const warehouseIds = parseJson<string[]>(row.warehouse_ids, []);
  const names = warehouseIds.map((id) => warehouses.get(id)).filter(Boolean);
  return {
    id: String(row.id),
    role: String(row.role) as PersonRole,
    name: String(row.name),
    phone: asText(row.phone),
    email: asText(row.email),
    telegramUsername: asText(row.telegram_username),
    due,
    returnDue: 0,
    allWarehouses: asBool(row.all_warehouses),
    warehouseIds,
    warehouseId: asText(row.warehouse_id),
    warehouseName: asBool(row.all_warehouses) ? "All warehouses" : names.join(", ") || null,
    permissionGroupId: asText(row.permission_group_id),
    owner: asBool(row.owner),
    active: asBool(row.active),
  };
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
