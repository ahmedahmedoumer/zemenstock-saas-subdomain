import { beforeAll, describe, expect, it } from "vitest";
import { onWeb, registerStock, startPhone, type Login, type Phone } from "./phone";

const unique = Date.now().toString(36);
let owner: Login;
let phone: Phone;

beforeAll(async () => {
  owner = await registerStock(`calls-${unique}`);
  phone = await startPhone(owner);
  await phone.sync();
});

describe("a new stock", () => {
  it("opens with what a first sale needs", async () => {
    const { api } = phone;
    const [access, entitlements, warehouses, units, banks, settings] = await Promise.all([
      api.getAccess(),
      api.getEntitlements(),
      api.getWarehouses(),
      api.getUnits(),
      api.getBanks(),
      api.getCompanySettings(),
    ]);
    expect(access).toMatchObject({ owner: true });
    expect(entitlements.expired).toBe(false);
    expect(warehouses).toHaveLength(1);
    expect(units.length).toBeGreaterThan(0);
    expect(banks).toMatchObject([{ kind: "cash" }]);
    expect(settings).toMatchObject({ taxDiscountEnabled: true });
    expect((await api.getPeople("customer")).length).toBeGreaterThan(0);
  });
});

describe("pages that need a connection", () => {
  it("runs a month of HRM, and keeps the pages readable offline", async () => {
    const { api } = phone;
    // Made on the phone, so its id there differs from the server's.
    const staff = await api.createPerson({ role: "user", name: "Meron", email: `meron-${unique}@phone.test`, password: "a-long-password", allWarehouses: true });
    await expect(api.createLeave({ personId: staff.id, leaveTypeId: "x", from: "2026-11-02", to: "2026-11-02", reason: "-" })).rejects.toThrow("not synced yet");
    expect(await phone.sync()).toMatchObject({ pendingCount: 0, conflictCount: 0 });
    const type = await api.createLeaveType({ name: "Annual", paid: true, maxDays: 10 });
    await api.updateLeaveType(type.id, { name: "Yearly", paid: true, maxDays: 12 });
    const leave = await api.createLeave({ personId: staff.id, leaveTypeId: type.id, from: "2026-11-02", to: "2026-11-03", reason: "Family" });
    await api.updateLeave(leave.id, { personId: staff.id, leaveTypeId: type.id, from: "2026-11-02", to: "2026-11-04", reason: "Family" });
    await api.decideLeave(leave.id, "approved");
    const leaves = await api.getLeave();
    expect(leaves).toMatchObject([{ personId: staff.id, personName: "Meron", status: "approved", to: "2026-11-04" }]);
    const board = await api.saveAttendance({ day: "2026-11-05", lines: [{ personId: staff.id, status: "present" }] });
    expect(board.day).toBe("2026-11-05");
    expect((await api.getAttendance("2026-11-05")).rows.find((row) => row.personId === staff.id)).toMatchObject({ status: "present" });
    // The approved leave fills in its own three days.
    expect((await api.getAttendanceDays()).map((day) => [day.day, day.present, day.leave])).toEqual([
      ["2026-11-05", 1, 0],
      ["2026-11-04", 0, 1],
      ["2026-11-03", 0, 1],
      ["2026-11-02", 0, 1],
    ]);
    expect(await api.getAttendanceRecords()).toHaveLength(4);
    const [holiday] = await api.createHoliday({ name: "Rest", from: "2026-11-20", to: "2026-11-20" });
    await api.updateHoliday(holiday.id, { name: "Feast", from: "2026-11-21" });
    expect(await api.getHolidays()).toMatchObject([{ name: "Feast", day: "2026-11-21" }]);
    await api.deleteHoliday(holiday.id);
    await api.saveSalaries([{ personId: staff.id, monthlySalary: 3000 }]);
    expect((await api.getSalaries()).find((row) => row.personId === staff.id)).toMatchObject({ monthlySalary: 3000 });
    const run = await api.generatePayroll("2026-11");
    expect((await api.getPayroll(run.id)).lines.length).toBeGreaterThan(0);
    await api.payPayroll(run.id);
    expect(await api.getPayrollRuns()).toMatchObject([{ month: "2026-11", status: "paid" }]);
    const slips = await api.getPayslips();
    expect(slips.length).toBeGreaterThan(0);

    phone.connect("down");
    expect(await api.getLeave()).toEqual(leaves);
    expect(await api.getPayslips()).toEqual(slips);
    await expect(api.getAttendance("2026-01-01")).rejects.toThrow("needs a connection");
    await expect(api.generatePayroll("2026-10")).rejects.toThrow("needs an internet connection");
    phone.connect("up");
    await expect(api.deleteLeave(leave.id)).rejects.toThrow("Approved leave stays");
    const other = await api.createLeaveType({ name: "Study", paid: false, maxDays: 2 });
    const open = await api.createLeave({ personId: staff.id, leaveTypeId: other.id, from: "2026-12-01", to: "2026-12-01", reason: "Exam" });
    await api.deleteLeave(open.id);
    await api.deleteLeaveType(other.id);
    expect(await api.getLeaveTypes()).toHaveLength(1);
  });

  it("quotes products and people made on the phone, and manages roles and categories", async () => {
    const { api } = phone;
    const roles = await import("@/lib/roles");
    const [warehouse] = await api.getWarehouses();
    const customer = await api.createPerson({ role: "customer", name: "Hana" });
    const product = await api.createProduct({ name: "Cup", code: "CUP", unit: "pc", cost: "1", price: "3", warehouseId: warehouse.id, initialQty: "9" });
    const category = await api.createExpenseCategory("Transport");
    await phone.sync();
    const quote = await api.createQuotation({ partyId: customer.id, warehouseId: warehouse.id, lines: [{ productId: product.id, qty: 2, unitPrice: 3, discount: 0 }] });
    expect(await api.getQuotations()).toMatchObject([{ id: quote.id, partyId: customer.id, grandTotal: 6 }]);
    await api.deleteExpenseCategory(category.id);
    expect(await api.getExpenseCategories()).toEqual([]);
    const role = await roles.createRole({ name: "Seller", description: "", permissions: {} });
    await roles.updateRole(role.id, { name: "Till", description: "", permissions: {} });
    expect((await roles.readPermissionGroups()).some((group) => group.name === "Till")).toBe(true);
    await roles.deleteRole(role.id);
  });

  it("explains what is wrong with a request", async () => {
    await expect(phone.api.createLeaveType({ name: "", paid: true, maxDays: 1 })).rejects.toMatchObject({ status: 400 });
    await expect(phone.api.getPayroll("00000000-0000-0000-0000-000000000000")).rejects.toMatchObject({ status: 404 });
  });

  it("edits and removes records, and moves stock between warehouses", async () => {
    const { api } = phone;
    const [main] = await api.getWarehouses();
    const second = await api.createWarehouse({ name: "Second" });
    await api.updateWarehouse(second.id, { name: "Annex", city: "Adama" });
    const [staff] = await api.getPeople("user");
    const [product] = await api.getProducts();
    const transfer = await api.createTransfer({ fromWarehouseId: main.id, toWarehouseId: second.id, receiverId: staff.id, lines: [{ productId: product.id, qty: 1 }] });
    await api.saveCompanySettings({ ...(await api.getCompanySettings()), company: "Calls PLC", defaultWarehouseId: second.id });
    const gone = await api.createPerson({ role: "customer", name: "Gone" });
    expect(await phone.sync()).toMatchObject({ pendingCount: 0, conflictCount: 0, lastError: null });
    await api.deletePerson(gone.id);
    expect(await phone.sync()).toMatchObject({ pendingCount: 0, conflictCount: 0, lastError: null });
    const people = await onWeb<{ name: string }[]>(owner, "GET", "/people");
    expect(people.some((person) => person.name === "Gone")).toBe(false);
    expect((await api.getTransfers()).find((row) => row.id === transfer.id)).toMatchObject({ toWarehouseName: "Annex", status: "pending" });
    expect(await api.getCompanySettings()).toMatchObject({ company: "Calls PLC", defaultWarehouseId: second.id });
    expect(await onWeb(owner, "GET", "/settings")).toMatchObject({ company: "Calls PLC" });
  });
});

describe("a big stock", () => {
  it("stays quick on the phone with 3,000 products and 300 sales made offline", async () => {
    const { api } = phone;
    const db = await phone.database();
    const [warehouse] = await api.getWarehouses();
    const [customer] = await api.getPeople("customer");
    await db.transaction(async (tx) => {
      const { RecordWriter } = await import("@/lib/offline/apply");
      const writer = new RecordWriter(tx);
      for (let index = 0; index < 3000; index += 1) {
        await writer.write("product", { id: `product-${index}`, name: `Item ${index}`, code: `I${index}`, unit: "pc", cost: 1, price: 2, warehouseId: warehouse.id, stocks: [{ warehouseId: warehouse.id, qty: 50, tracked: true }] });
      }
    });
    const [product] = await api.getProducts();
    phone.connect("down");
    const timed = async (work: () => Promise<unknown>) => {
      const started = performance.now();
      await work();
      return performance.now() - started;
    };
    const selling = await timed(async () => {
      for (let index = 0; index < 300; index += 1) {
        await api.createSale({
          partyId: customer.id, warehouseId: warehouse.id, paymentStatus: "paid", paymentMethod: "cash", date: "2026-12-01",
          lines: [{ productId: product.id, qty: 0.01, unitPrice: 2, discount: 0 }],
        });
      }
    });
    expect(selling / 300).toBeLessThan(30);
    expect(await timed(() => api.getProducts())).toBeLessThan(400);
    expect(await timed(() => api.getSales())).toBeLessThan(300);
    expect(await timed(() => api.getPeople())).toBeLessThan(200);
    expect(await timed(() => api.getDashboard({ from: "2026-12-01", to: "2026-12-31" }))).toBeLessThan(400);
    phone.connect("up");
    expect(await timed(() => phone.sync())).toBeLessThan(30_000);
    expect(await phone.status()).toMatchObject({ pendingCount: 0, conflictCount: 0, lastError: null });
    // The made-up products are not on the server, so the count of real ones is what a fresh copy brings.
    expect((await api.getSales()).length).toBe(300);
  });
});
