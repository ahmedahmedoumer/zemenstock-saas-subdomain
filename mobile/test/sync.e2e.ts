import { beforeAll, describe, expect, it } from "vitest";
import type { Product, Trade, TradeInput } from "@/lib/api";
import { addStaff, onWeb, registerStock, signIn, startPhone, type Login, type Phone } from "./phone";

const unique = Date.now().toString(36);
let owner: Login;
let phone: Phone;
const ids = { warehouse: "", customer: "", supplier: "", product: "" };

const today = () => new Date().toISOString().slice(0, 10);
const sale = (qty: number, extra: Partial<TradeInput> = {}): TradeInput => ({
  partyId: ids.customer,
  warehouseId: ids.warehouse,
  paymentStatus: "paid",
  paymentMethod: "cash",
  date: today(),
  lines: [{ productId: ids.product, qty, unitPrice: 20, discount: 0 }],
  ...extra,
});
const onServer = async () => (await onWeb<Product>(owner, "GET", `/products/${ids.product}`)).totalQty;
const onPhone = async (id = ids.product) => (await phone.api.getProduct(id)).totalQty;
const clean = { pendingCount: 0, failedCount: 0, conflictCount: 0, lastError: null };

beforeAll(async () => {
  owner = await registerStock(`sync-${unique}`);
  const [warehouse] = await onWeb<{ id: string }[]>(owner, "GET", "/warehouses");
  const people = await onWeb<{ id: string; role: string }[]>(owner, "GET", "/people");
  ids.warehouse = warehouse.id;
  ids.customer = people.find((person) => person.role === "customer")!.id;
  ids.supplier = people.find((person) => person.role === "supplier")!.id;
  const product = await onWeb<Product>(owner, "POST", "/products", {
    name: "Soap",
    code: "SOAP",
    unit: "pc",
    cost: "10",
    price: "20",
    warehouseId: ids.warehouse,
    initialQty: "1000",
  });
  ids.product = product.id;
  phone = await startPhone(owner);
  expect(await phone.sync()).toMatchObject(clean);
});

describe("a day without a connection", () => {
  it("keeps working offline and gives the server the same records once", async () => {
    phone.connect("down");
    const { api } = phone;
    const warehouse = await api.createWarehouse({ name: "Shop" });
    const supplier = await api.createPerson({ role: "supplier", name: "Factory" });
    const customer = await api.createPerson({ role: "customer", name: "Sara" });
    const bank = await api.createBank({ name: "CBE", openingBalance: 500 });
    const tea = await api.createProduct({ name: "Tea", code: "TEA", unit: "pc", cost: "5", price: "10", warehouseId: warehouse.id, initialQty: "10", orderTax: "15" });
    expect(tea.totalQty).toBe(10);
    await api.createPurchase({
      partyId: supplier.id,
      warehouseId: warehouse.id,
      paymentStatus: "pending",
      date: today(),
      lines: [{ productId: tea.id, qty: 40, unitPrice: 5, discount: 0, tax: 0 }],
    });
    // 45 needs the purchase above to reach the server first. The tax is part of what is paid.
    const sold = await api.createSale({
      partyId: customer.id,
      warehouseId: warehouse.id,
      paymentStatus: "partial",
      payments: [
        { paymentMethod: "bank", bankId: bank.id, amount: 100 },
        { paymentMethod: "cash", amount: 50 },
      ],
      date: today(),
      lines: [{ productId: tea.id, qty: 45, unitPrice: 10, discount: 0, tax: 67.5, taxType: "exclusive" }],
    });
    expect(sold).toMatchObject({ grandTotal: 517.5, paidAmount: 150, due: 367.5 });
    const paid = await api.addSalePayment(sold.id, { amount: 367.5, paymentMethod: "bank", bankId: bank.id });
    expect(paid).toMatchObject({ paymentStatus: "paid", due: 0 });
    await api.createSaleReturn({ sourceId: sold.id, lines: [{ productId: tea.id, qty: 5 }] });
    await api.createAdjustment({ warehouseId: warehouse.id, lines: [{ productId: tea.id, actualQty: 9 }] });
    const rent = await api.createExpenseCategory("Rent");
    await api.createExpense({ categoryId: rent.id, warehouseId: warehouse.id, amount: 30, paymentMethod: "cash", schedule: "fixed", date: today() });
    expect(await onPhone(tea.id)).toBe(9);
    const banks = await api.getBanks();
    const offline = await api.getDashboard({ from: today(), to: today() });
    expect((await phone.status()).pendingCount).toBe(12);

    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);

    const products = await onWeb<Product[]>(owner, "GET", "/products");
    const onWebTea = products.filter((product) => product.code === "TEA");
    expect(onWebTea).toHaveLength(1);
    expect(onWebTea[0].totalQty).toBe(9);
    expect(await onPhone(tea.id)).toBe(9);
    const webSale = (await onWeb<Trade[]>(owner, "GET", "/sales")).find((row) => row.partyName === "Sara");
    expect(webSale).toMatchObject({ grandTotal: 517.5, paidAmount: 517.5, paymentStatus: "paid" });
    // The phone shows the same records as before, under the ids its screens already use.
    expect(await api.getSale(sold.id)).toMatchObject({ reference: webSale!.reference, partyId: customer.id, paidAmount: 517.5, syncStatus: "synced" });
    expect(await api.getSalePayments(sold.id)).toHaveLength(3);
    expect(await api.getBanks()).toEqual(banks);
    const webBanks = await onWeb<{ name: string; balance: number }[]>(owner, "GET", "/banks");
    expect(webBanks.map(({ name, balance }) => ({ name, balance })).sort((a, b) => a.name.localeCompare(b.name))).toEqual(
      banks.map(({ name, balance }) => ({ name, balance })).sort((a, b) => a.name.localeCompare(b.name)),
    );
    const { recentSales: _, topProducts: _p, topCustomers: _c, ...totals } = offline;
    expect(await api.getDashboard({ from: today(), to: today() })).toMatchObject(totals);
    expect(await onWeb(owner, "GET", `/dashboard?from=${today()}&to=${today()}`)).toMatchObject(totals);
  });

  it("survives a restart with changes still waiting", async () => {
    phone.connect("down");
    const before = await onPhone();
    await phone.api.createSale(sale(3));
    phone = await startPhone(owner, { connection: "down", folder: phone.folder });
    expect(await onPhone()).toBe(before - 3);
    expect((await phone.status()).pendingCount).toBe(1);
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    expect(await onServer()).toBe(before - 3);
  });

  it("saves a change once when the answer to it is lost", async () => {
    const before = await onServer();
    phone.connect("down");
    await phone.api.createSale(sale(4));
    phone.connect("deaf");
    expect(await phone.sync()).toMatchObject({ pendingCount: 1, lastError: expect.stringContaining("Cannot reach the server") });
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    expect(await onServer()).toBe(before - 4);
    expect(await onPhone()).toBe(before - 4);
  });

  it("edits, pays and deletes the same sale offline in order", async () => {
    phone.connect("down");
    const before = await onPhone();
    const kept = await phone.api.createSale(sale(5, { paymentStatus: "pending" }));
    await phone.api.updateSale(kept.id, sale(8, { paymentStatus: "pending" }));
    await phone.api.addSalePayment(kept.id, { amount: 60, paymentMethod: "cash" });
    const dropped = await phone.api.createSale(sale(50));
    await phone.api.deleteSale(dropped.id);
    expect(await onPhone()).toBe(before - 8);
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    expect(await phone.api.getSale(kept.id)).toMatchObject({ grandTotal: 160, paidAmount: 60, paymentStatus: "partial" });
    expect(await onServer()).toBe(before - 8);
    await phone.api.deleteSale(kept.id);
    expect(await phone.sync()).toMatchObject(clean);
    expect(await onServer()).toBe(before);
    expect(await onPhone()).toBe(before);
    expect((await phone.api.getSales()).some((row) => row.id === kept.id)).toBe(false);
  });

  it("sends a change made while a sync is running", async () => {
    const running = phone.sync();
    await phone.api.createSale(sale(1));
    void phone.sync();
    await running;
    expect(await phone.status()).toMatchObject(clean);
  });
});

describe("changes made elsewhere", () => {
  it("shows web edits and deletes, and reads nothing again when nothing changed", async () => {
    const made = await onWeb<Trade>(owner, "POST", "/sales", sale(2));
    await phone.sync();
    expect(await phone.api.getSale(made.id)).toMatchObject({ grandTotal: 40 });
    const { revision } = await phone.sync();
    expect((await phone.sync()).revision).toBe(revision);
    await onWeb(owner, "DELETE", `/sales/${made.id}`);
    await phone.sync();
    await expect(phone.api.getSale(made.id)).rejects.toThrow("Sale not found");
    expect(await onPhone()).toBe(await onServer());
  });

  it("joins edits to different details and asks about the same one", async () => {
    const person = await onWeb<{ id: string }>(owner, "POST", "/people", { role: "customer", name: "Abebe", phone: "0911" });
    await phone.sync();
    const read = async () => (await onWeb<{ id: string; name: string; phone: string; email: string }[]>(owner, "GET", "/people")).find((row) => row.id === person.id);
    phone.connect("down");
    await phone.api.updatePerson(person.id, { role: "customer", name: "Abebe", phone: "0922" });
    await onWeb(owner, "PATCH", `/people/${person.id}`, { role: "customer", name: "Abebe", phone: "0911", email: "abebe@x.test" });
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    expect(await read()).toMatchObject({ phone: "0922", email: "abebe@x.test" });

    const clash = async () => {
      phone.connect("down");
      await phone.api.updatePerson(person.id, { role: "customer", name: "Abebe", phone: `phone-${Math.random()}`.slice(0, 12), email: "abebe@x.test" });
      await onWeb(owner, "PATCH", `/people/${person.id}`, { role: "customer", name: "Abebe", phone: `web-${Math.random()}`.slice(0, 12), email: "abebe@x.test" });
      phone.connect("up");
      expect(await phone.sync()).toMatchObject({ conflictCount: 1 });
      return (await phone.waiting())[0];
    };
    const mine = await clash();
    expect(mine).toMatchObject({ status: "conflict", code: "edit_conflict" });
    await phone.conflicts.sendAgain(mine.id, { keepMine: true });
    expect(await phone.sync()).toMatchObject(clean);
    expect((await read())?.phone).toMatch(/^phone/);

    const theirs = await clash();
    await phone.conflicts.useServerVersion(theirs.id);
    expect(await phone.sync()).toMatchObject(clean);
    expect((await phone.api.getPeople("customer")).find((row) => row.id === person.id)?.phone).toMatch(/^web/);
    expect((await read())?.phone).toMatch(/^web/);
  });

  it("gives the stock back when a sale the server refused is dropped", async () => {
    const rare = await onWeb<Product>(owner, "POST", "/products", {
      name: "Rare", code: "RARE", unit: "pc", cost: "1", price: "2", warehouseId: ids.warehouse, initialQty: "5",
    });
    await phone.sync();
    phone.connect("down");
    const line = { productId: rare.id, qty: 4, unitPrice: 2, discount: 0 };
    const mine = await phone.api.createSale(sale(0, { lines: [line], paymentStatus: "pending" }));
    await phone.api.addSalePayment(mine.id, { amount: 3, paymentMethod: "cash" });
    await onWeb(owner, "POST", "/sales", sale(0, { lines: [line] }));
    phone.connect("up");
    expect(await phone.sync()).toMatchObject({ conflictCount: 1, pendingCount: 1 });
    const held = (await phone.waiting()).find((row) => row.status === "conflict")!;
    expect(held).toMatchObject({ code: "stock_conflict", entityId: mine.id });
    expect(await phone.conflicts.countDropped(held.id)).toBe(2);
    await phone.conflicts.useServerVersion(held.id);
    expect(await phone.sync()).toMatchObject(clean);
    expect(await onPhone(rare.id)).toBe(1);
    await expect(phone.api.getSale(mine.id)).rejects.toThrow("Sale not found");
  });
});

describe("the same rules as the website", () => {
  it("dates a sale made offline on the day it was made", async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const day = yesterday.slice(0, 10);
    phone.connect("down");
    const made = await phone.api.createSale(sale(2, { date: day }));
    const db = await phone.database();
    await db.run("UPDATE sync_queue SET created_at = ? WHERE entity_id = ?", [yesterday, made.id]);
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    const [onServerSale] = (await onWeb<(Trade & { createdAt: string })[]>(owner, "GET", "/sales")).filter((row) => row.date === day);
    expect(onServerSale.createdAt).toBe(yesterday);
    const [payment] = await phone.api.getSalePayments(made.id);
    expect(payment.createdAt).toBe(yesterday);
  });

  it("gives a product made offline the general category and brand, and its first stock", async () => {
    phone.connect("down");
    const made = await phone.api.createProduct({ name: "Salt", code: "SALT", unit: "pcs", cost: "1", price: "2", warehouseId: ids.warehouse, initialQty: "7" });
    expect(made).toMatchObject({ category: "General Category", brand: "General Brand", totalQty: 7 });
    phone.connect("up");
    expect(await phone.sync()).toMatchObject(clean);
    const web = (await onWeb<Product[]>(owner, "GET", "/products")).find((product) => product.code === "SALT");
    expect(web).toMatchObject({ category: "General Category", brand: "General Brand", totalQty: 7 });
    const moves = await onWeb<{ kind: string; change: number }[]>(owner, "GET", `/stock-movements?productId=${web!.id}`);
    expect(moves).toMatchObject([{ kind: "opening", change: 7 }]);
  });

  it("filters every report by day and warehouse", async () => {
    const all = { from: "1970-01-01", to: today(), warehouseId: "" };
    const kinds = ["profit", "sale", "purchase", "sale-return", "purchase-return", "expense", "payment", "product", "customer", "supplier", "warehouse", "stock", "alerts"] as const;
    for (const kind of kinds) {
      const report = await phone.report(kind, all);
      for (const row of report.rows) expect(row.cells, kind).toHaveLength(report.headers.length);
    }
    const sales = await onWeb<Trade[]>(owner, "GET", "/sales");
    const warehouses = await phone.api.getWarehouses();
    const shop = warehouses.find((warehouse) => warehouse.name === "Shop")!;
    const count = async (filters: Partial<typeof all>) => (await phone.report("sale", { ...all, ...filters })).rows.length;
    expect(await count({})).toBe(sales.length);
    expect(await count({ from: today() })).toBe(sales.filter((row) => row.date === today()).length);
    expect(await count({ warehouseId: shop.id })).toBe(sales.filter((row) => row.warehouseName === "Shop").length);
    expect(await count({ to: "2000-01-01" })).toBe(0);
    expect((await phone.report("stock", all)).headers).toContain("Closing");
    phone.connect("down");
    expect((await phone.report("stock", { ...all, from: "2001-01-01" })).note).toBeTruthy();
    phone.connect("up");
  });
});

describe("logins and stocks", () => {
  it("closes the app of a person whose account is switched off, and keeps their work", async () => {
    const staff = await addStaff(owner, `staff-${unique}`);
    const theirs = await startPhone(staff);
    expect(await theirs.sync()).toMatchObject(clean);
    expect(theirs.switchedOff()).toBe(false);
    await phone.sync();
    const person = (await phone.api.getPeople("user")).find((row) => row.email === staff.email)!;
    expect(person.active).toBe(true);
    theirs.connect("down");
    await theirs.api.createSale(sale(1));
    await phone.api.setPersonActive(person.id, false);
    expect((await phone.api.getPeople("user")).find((row) => row.id === person.id)?.active).toBe(false);

    theirs.connect("up");
    expect(await theirs.sync()).toMatchObject({ signedOut: true, pendingCount: 1 });
    expect(theirs.switchedOff()).toBe(true);
    await expect(signIn(owner.slug, staff.email, staff.password)).rejects.toThrow("switched off");

    await phone.api.setPersonActive(person.id, true);
    // The old login stays ended. A new one sends what was waiting.
    expect(await theirs.sync()).toMatchObject({ signedOut: true });
    expect(theirs.switchedOff()).toBe(false);
    await theirs.signInAs(await signIn(owner.slug, staff.email, staff.password));
    expect(await theirs.sync()).toMatchObject(clean);
  });

  it("keeps the queue when the login expires", async () => {
    phone.connect("down");
    await phone.api.createSale(sale(1));
    phone.connect("up");
    phone.expireLogin();
    expect(await phone.sync()).toMatchObject({ signedOut: true, pendingCount: 1 });
    await phone.signInAs(await signIn(owner.slug, owner.email, owner.password));
    expect(await phone.sync()).toMatchObject({ ...clean, signedOut: false });
  });

  it("never shows one stock's records to another", async () => {
    const other = await registerStock(`other-${unique}`);
    const theirs = await startPhone(other);
    await theirs.sync();
    expect(await theirs.api.getProducts()).toEqual([]);
    expect(await theirs.api.getSales()).toEqual([]);
    // Their login sent to this stock's address.
    const intruder = await startPhone({ ...other, slug: owner.slug });
    const answer = await intruder.sync();
    expect(answer.lastError).toBeTruthy();
    expect(await intruder.api.getProducts()).toEqual([]);
  });

  it("removes everything from the phone on sign-out", async () => {
    const { existsSync } = await import("node:fs");
    const file = `${phone.folder}/zemenstock-${owner.slug}.db`;
    expect(existsSync(file)).toBe(true);
    await phone.signOut();
    expect(existsSync(file)).toBe(false);
  });
});
