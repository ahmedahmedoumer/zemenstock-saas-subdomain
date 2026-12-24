import { asNumber, asText, hideRecords, nowIso, tableOf } from "@/lib/offline/context";
import type { OfflineDatabase, SqlValue } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { setConfirmedBalance } from "@/lib/offline/ledger";
import type { PullPage, ServerRecord } from "@/lib/offline/remote";

type Values = Record<string, SqlValue>;

/**
 * Writes the server's records into the phone's tables. A record made on this phone keeps the id it
 * was given here, so everything that points at it is translated on the way in.
 */
export class RecordWriter {
  private readonly localIds = new Map<string, Map<string, string>>();
  private waiting: Set<string> | null = null;
  private readonly stamped = nowIso();

  constructor(private readonly db: OfflineDatabase) {}

  async page(page: PullPage) {
    if (page.snapshot) {
      // A full copy. Whatever is not in it was deleted, or this person may no longer see it.
      await hideRecords(this.db);
      await this.snapshot(page.snapshot);
    }
    for (const change of page.changes) {
      if (change.operation === "delete") await this.remove(change.entityType, change.entityId);
      else if (change.record && typeof change.record === "object") await this.write(change.entityType, change.record as ServerRecord);
    }
  }

  private async snapshot(snapshot: ServerRecord) {
    // Records come after the ones they point at.
    const kinds: [string, string][] = [
      ["warehouses", "warehouse"],
      ["units", "unit"],
      ["people", "person"],
      ["banks", "bank"],
      ["expenseCategories", "expense_category"],
      ["products", "product"],
      ["sales", "sale"],
      ["purchases", "purchase"],
      ["adjustments", "stock_adjustment"],
      ["transfers", "stock_transfer"],
      ["saleReturns", "sale_return"],
      ["purchaseReturns", "purchase_return"],
      ["expenses", "expense"],
      ["payments", "payment"],
    ];
    for (const [list, type] of kinds) {
      for (const record of asRecords(snapshot[list])) await this.write(type, record);
    }
    if (snapshot.settings) await this.write("settings", snapshot.settings as ServerRecord);
    if (snapshot.entitlements) {
      await this.db.run("INSERT OR REPLACE INTO entitlements_cache (tenant_id, payload, updated_at) VALUES (?, ?, ?)", [
        this.db.slug,
        JSON.stringify(snapshot.entitlements),
        this.stamped,
      ]);
    }
  }

  async write(entityType: string, record: ServerRecord) {
    switch (entityType) {
      case "settings":
        return this.settings(record);
      case "product":
        return this.product(record);
      case "warehouse":
        return this.save("warehouse", record, {
          name: String(record.name ?? ""),
          phone: asText(record.phone),
          email: asText(record.email),
          country: asText(record.country),
          city: asText(record.city),
          zip_code: asText(record.zipCode),
        });
      case "unit":
        return this.save("unit", record, { name: String(record.name ?? ""), short_name: String(record.shortName ?? record.name ?? "") });
      case "person":
        return this.save("person", record, {
          role: String(record.role ?? "customer"),
          name: String(record.name ?? ""),
          phone: asText(record.phone),
          email: asText(record.email),
          telegram_username: asText(record.telegramUsername),
          warehouse_id: await this.localId("warehouse", record.warehouseId),
          warehouse_ids: JSON.stringify(await Promise.all(asList(record.warehouseIds).map((id) => this.localId("warehouse", id)))),
          all_warehouses: record.allWarehouses ? 1 : 0,
          permission_group_id: asText(record.permissionGroupId),
          owner: record.owner ? 1 : 0,
          active: record.active === false ? 0 : 1,
        });
      case "bank":
        return this.save("bank", record, {
          name: String(record.name ?? ""),
          account_number: asText(record.accountNumber),
          kind: record.kind === "cash" ? "cash" : "bank",
          opening_balance: asNumber(record.openingBalance),
        });
      case "sale":
      case "purchase":
        return this.trade(entityType, record);
      case "payment":
        return this.payment(record);
      case "stock_adjustment":
        return this.adjustment(record);
      case "stock_transfer":
        return this.transfer(record);
      case "sale_return":
      case "purchase_return":
        return this.returned(entityType, record);
      case "expense_category":
        return this.save("expense_category", record, { name: String(record.name ?? "") });
      case "expense":
        return this.save("expense", record, {
          reference: String(record.reference ?? ""),
          category_id: await this.localId("expense_category", record.categoryId),
          category_name: asText(record.categoryName),
          warehouse_id: (await this.localId("warehouse", record.warehouseId)) ?? "",
          amount: asNumber(record.amount),
          payment_method: asText(record.paymentMethod),
          bank_id: await this.localId("bank", record.bankId),
          payslip_url: asText(record.payslipUrl),
          schedule: record.schedule === "range" ? "range" : "fixed",
          date: asText(record.date),
          start_date: asText(record.startDate),
          end_date: asText(record.endDate),
          details: asText(record.details),
          created_by_id: asText(record.createdById),
          confirmation: "server",
        });
    }
  }

  async remove(entityType: string, serverId: string) {
    const table = tableOf(entityType);
    const id = await this.localId(entityType, serverId);
    if (!table || !id || (await this.isWaiting(id))) return;
    await this.db.run(`UPDATE ${table} SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`, [this.stamped, id]);
  }

  /** The payments of one document as the server has them, in place of the ones guessed for `operationId`. */
  async replacePayments(documentId: string, operationId: string, payments: ServerRecord[]) {
    await this.db.run("DELETE FROM payments WHERE operation_id = ? AND confirmation = 'local'", [operationId]);
    await this.db.run("UPDATE payments SET deleted_at = ? WHERE source_id = ? AND confirmation = 'server' AND deleted_at IS NULL", [
      this.stamped,
      documentId,
    ]);
    for (const payment of payments) await this.payment(payment);
  }

  /** Records are matched again after a change is settled, because it may have given one its server id. */
  forget() {
    this.waiting = null;
    this.localIds.clear();
  }

  private async product(record: ServerRecord) {
    const id = await this.save("product", record, {
      name: String(record.name ?? ""),
      generic_name: asText(record.genericName),
      code: String(record.code ?? ""),
      cost: asNumber(record.cost),
      price: asNumber(record.price),
      unit: String(record.unit ?? "pcs"),
      purchase_unit: asText(record.purchaseUnit),
      sales_unit: asText(record.salesUnit),
      discount: asNumber(record.discount),
      order_tax: asNumber(record.orderTax),
      tax_type: record.taxType === "inclusive" ? "inclusive" : "exclusive",
      warehouse_id: (await this.localId("warehouse", record.warehouseId)) ?? "",
      category: asText(record.category),
      brand: asText(record.brand),
      model: asText(record.model),
      barcode_symbology: asText(record.barcodeSymbology),
      featured: record.featured ? 1 : 0,
      has_commission: record.hasCommission ? 1 : 0,
      commission_type: asText(record.commissionType),
      commission_value: record.commissionValue == null ? null : asNumber(record.commissionValue),
      note: asText(record.note),
      stock_alert: record.stockAlert == null ? null : asNumber(record.stockAlert),
      image_url: asText(record.imageUrl),
      image_urls: JSON.stringify(record.imageUrls ?? []),
      confirmation: "server",
    });
    // The count is the server's even while an edit to the product waits.
    for (const stock of asRecords(record.stocks)) {
      if (!stock.tracked) continue;
      const warehouseId = await this.localId("warehouse", stock.warehouseId);
      if (!warehouseId) continue;
      await setConfirmedBalance(this.db, id, warehouseId, asNumber(stock.qty), stock.stockAlert == null ? null : asNumber(stock.stockAlert));
    }
  }

  private async trade(kind: "sale" | "purchase", record: ServerRecord) {
    const id = await this.save(kind, record, {
      reference: String(record.reference ?? ""),
      party_id: (await this.localId("person", record.partyId)) ?? "",
      warehouse_id: (await this.localId("warehouse", record.warehouseId)) ?? "",
      discount: asNumber(record.discount),
      payment_status: String(record.paymentStatus ?? "pending"),
      payment_method: asText(record.paymentMethod),
      bank_id: await this.localId("bank", record.bankId),
      paid_amount: asNumber(record.paidAmount),
      fulfillment_status: String(record.fulfillmentStatus ?? (kind === "sale" ? "completed" : "received")),
      notes: asText(record.notes),
      date: asText(record.date),
      created_by_id: asText(record.createdById),
      confirmation: "server",
    });
    const table = kind === "sale" ? "sale_items" : "purchase_items";
    await this.lines(table, kind === "sale" ? "sale_id" : "purchase_id", id, record.lines, async (line, index) => ({
      product_id: (await this.localId("product", line.productId)) ?? "",
      qty: asNumber(line.qty),
      unit: asText(line.unit),
      unit_price: asNumber(line.unitPrice),
      discount: asNumber(line.discount),
      tax: asNumber(line.tax),
      tax_type: line.taxType === "inclusive" ? "inclusive" : "exclusive",
      sort_order: index,
    }));
  }

  private async payment(record: ServerRecord) {
    const source = String(record.source ?? "sale");
    const parent = source.replace("-", "_");
    await this.save("payment", record, {
      source,
      source_id: (await this.localId(tableOf(parent) ? parent : "sale", record.sourceId)) ?? "",
      reference: String(record.reference ?? ""),
      party_name: String(record.partyName ?? ""),
      method: record.method === "bank" ? "bank" : "cash",
      bank_id: await this.localId("bank", record.bankId),
      payslip_url: asText(record.payslipUrl),
      direction: record.direction === "out" ? "out" : "in",
      amount: asNumber(record.amount),
      warehouse_id: await this.localId("warehouse", record.warehouseId),
      created_by_id: asText(record.createdById),
      confirmation: "server",
    });
  }

  private async adjustment(record: ServerRecord) {
    const id = await this.save("stock_adjustment", record, {
      reference: String(record.reference ?? ""),
      warehouse_id: (await this.localId("warehouse", record.warehouseId)) ?? "",
      notes: asText(record.notes),
      date: asText(record.date),
      created_by_id: asText(record.createdById),
      confirmation: "server",
    });
    await this.lines("stock_adjustment_items", "adjustment_id", id, record.lines, async (line) => ({
      product_id: (await this.localId("product", line.productId)) ?? "",
      system_qty: asNumber(line.systemQty),
      actual_qty: asNumber(line.actualQty),
      difference: asNumber(line.difference),
    }));
  }

  private async transfer(record: ServerRecord) {
    const id = await this.save("stock_transfer", record, {
      reference: String(record.reference ?? ""),
      from_warehouse_id: (await this.localId("warehouse", record.fromWarehouseId)) ?? "",
      to_warehouse_id: (await this.localId("warehouse", record.toWarehouseId)) ?? "",
      receiver_id: await this.localId("person", record.receiverId),
      status: String(record.status ?? "pending"),
      notes: asText(record.notes),
      discount: asNumber(record.discount),
      order_tax: asNumber(record.orderTax),
      shipping: asNumber(record.shipping),
      date: asText(record.date),
      created_by_id: asText(record.createdById),
      confirmation: "server",
    });
    await this.lines("stock_transfer_items", "transfer_id", id, record.lines, async (line) => ({
      product_id: (await this.localId("product", line.productId)) ?? "",
      qty: asNumber(line.qty),
      unit_cost: line.unitCost == null ? null : asNumber(line.unitCost),
      discount: asNumber(line.discount),
      tax: asNumber(line.tax),
    }));
  }

  private async returned(type: "sale_return" | "purchase_return", record: ServerRecord) {
    const kind = type === "sale_return" ? "sale" : "purchase";
    const id = await this.save(type, record, {
      kind,
      reference: String(record.reference ?? ""),
      source_id: (await this.localId(kind, record.sourceId)) ?? "",
      source_reference: String(record.sourceReference ?? ""),
      party_id: (await this.localId("person", record.partyId)) ?? "",
      warehouse_id: (await this.localId("warehouse", record.warehouseId)) ?? "",
      discount: asNumber(record.discount),
      payment_status: String(record.paymentStatus ?? "pending"),
      paid_amount: asNumber(record.paidAmount),
      notes: asText(record.notes),
      created_by_id: asText(record.createdById),
      confirmation: "server",
    });
    await this.lines("stock_return_items", "return_id", id, record.lines, async (line) => ({
      product_id: (await this.localId("product", line.productId)) ?? "",
      qty: asNumber(line.qty),
      unit_price: asNumber(line.unitPrice),
      discount: asNumber(line.discount),
    }));
  }

  private async settings(record: ServerRecord) {
    if (await this.isWaiting(this.db.slug)) return;
    const settings = {
      ...record,
      defaultCustomerId: await this.localId("person", record.defaultCustomerId),
      defaultWarehouseId: await this.localId("warehouse", record.defaultWarehouseId),
    };
    await this.db.run("INSERT OR REPLACE INTO company_settings (tenant_id, payload, updated_at, sync_status) VALUES (?, ?, ?, 'synced')", [
      this.db.slug,
      JSON.stringify(settings),
      this.stamped,
    ]);
  }

  /** Inserts or updates one record and returns its id on this phone. A record with an unsent change stays as it is. */
  private async save(entityType: string, record: ServerRecord, values: Values) {
    const table = tableOf(entityType)!;
    const serverId = String(record.id);
    const id = (await this.localId(entityType, serverId))!;
    if (await this.isWaiting(id)) {
      await this.db.run(`UPDATE ${table} SET server_id = ? WHERE id = ? AND server_id IS NULL`, [serverId, id]);
      return id;
    }
    const kept: Values = { ...values, server_id: serverId, updated_at: this.stamped, sync_status: "synced", deleted_at: null };
    const all: Values = { id, tenant_id: this.db.slug, created_at: asText(record.createdAt) ?? this.stamped, ...kept };
    const updates = { ...kept, ...(record.createdAt ? { created_at: all.created_at } : {}) };
    await this.db.run(
      `INSERT INTO ${table} (${Object.keys(all).join(", ")}) VALUES (${Object.keys(all).map(() => "?").join(", ")})
       ON CONFLICT (id) DO UPDATE SET ${Object.keys(updates).map((column) => `${column} = excluded.${column}`).join(", ")}`,
      Object.values(all),
    );
    return id;
  }

  private async lines(table: string, column: string, id: string, lines: unknown, toValues: (line: ServerRecord, index: number) => Promise<Values>) {
    if (!Array.isArray(lines) || (await this.isWaiting(id))) return;
    await this.db.run(`DELETE FROM ${table} WHERE ${column} = ?`, [id]);
    for (const [index, line] of asRecords(lines).entries()) {
      const values: Values = { id: uuidv7(), tenant_id: this.db.slug, [column]: id, ...(await toValues(line, index)) };
      await this.db.run(
        `INSERT INTO ${table} (${Object.keys(values).join(", ")}) VALUES (${Object.keys(values).map(() => "?").join(", ")})`,
        Object.values(values),
      );
    }
  }

  /** Only records made on this phone have two ids, so those are the only ones read. */
  private async localId(entityType: string, value: unknown): Promise<string | null> {
    const id = asText(value);
    if (!id) return null;
    const table = tableOf(entityType);
    if (!table) return id;
    let ids = this.localIds.get(table);
    if (!ids) {
      const rows = await this.db.all<{ id: string; server_id: string }>(`SELECT id, server_id FROM ${table} WHERE server_id <> id`);
      ids = new Map(rows.map((row) => [row.server_id, row.id]));
      this.localIds.set(table, ids);
    }
    return ids.get(id) ?? id;
  }

  private async isWaiting(id: string) {
    if (!this.waiting) {
      const rows = await this.db.all<{ id: string }>(
        "SELECT entity_id as id FROM sync_queue UNION SELECT document_id FROM sync_queue WHERE document_id IS NOT NULL",
      );
      this.waiting = new Set(rows.map((row) => row.id));
    }
    return this.waiting.has(id);
  }
}

function asRecords(value: unknown) {
  return Array.isArray(value) ? (value.filter((item) => item && typeof item === "object") as ServerRecord[]) : [];
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
