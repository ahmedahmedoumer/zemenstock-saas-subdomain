"use client";

import { FormEvent, useEffect, useMemo, useRef } from "react";
import { useAccess } from "@/lib/access";
import { cachedWarehouses, cachedBanks, cachedCompanySettings } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";
import {
  Bank,
  CompanySettings,
  Person,
  Product,
  Warehouse,
  createSale,
      getPeople,
  getProducts,
    imageSrc,
  money,
  productImages,
} from "@/lib/api";
import { writePosDisplay } from "@/lib/pos-cart";
import { usePageStore } from "@/lib/use-page-store";

type CartLine = {
  productId: string;
  name: string;
  code: string;
  unit: string;
  qty: number;
  unitPrice: number;
};

type PosPayment = { key: string; accountId: string; amount: string; touched: boolean };

function blankPayment(amount = ""): PosPayment {
  return { key: `pay-${Date.now()}-${Math.random()}`, accountId: "cash", amount, touched: false };
}

export function PosView() {
  const access = useAccess();
  const { t } = useAppearance();
  const searchRef = useRef<HTMLInputElement>(null);
  const overAlert = useRef("");
  const [
    { products, customers, warehouses, banks, company, customerId, warehouseId, lines, query, discount, payments, note, notice, saved, error, pending, ready },
    set,
  ] = usePageStore(() => ({
    products: [] as Product[],
    customers: [] as Person[],
    warehouses: [] as Warehouse[],
    banks: [] as Bank[],
    company: null as CompanySettings | null,
    customerId: "",
    warehouseId: "",
    lines: [] as CartLine[],
    query: "",
    discount: 0,
    payments: [blankPayment()] as PosPayment[],
    note: "",
    notice: null as string | null,
    saved: null as string | null,
    error: null as string | null,
    pending: false,
    ready: false,
  }));

  const charges = company?.taxDiscountEnabled !== false;
  const allowNegative = company?.allowNegativeSale === true;
  const catalog = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const transferBanks = banks.filter((bank) => bank.kind !== "cash");
  const warehouseName = warehouses.find((warehouse) => warehouse.id === warehouseId)?.name ?? "";
  const customerName = customers.find((customer) => customer.id === customerId)?.name ?? "";

  function onHand(product: Product) {
    return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
  }

  const priced = lines.map((line) => {
    const product = catalog.get(line.productId);
    const amounts = linePayable(line.qty, line.unitPrice, product, charges);
    return { ...line, ...amounts };
  });
  const subtotal = round2(priced.reduce((sum, line) => sum + line.subtotal, 0));
  const safeDiscount = charges ? Math.min(Math.max(discount, 0), subtotal) : 0;
  const grandTotal = round2(subtotal - safeDiscount);
  const settlement = useMemo(() => settlePayments(payments, grandTotal), [payments, grandTotal]);

  useEffect(() => {
    let active = true;
    Promise.all([getProducts(), getPeople("customer"), cachedWarehouses(), cachedBanks(), cachedCompanySettings().catch(() => null)])
      .then(([productRows, people, allWarehouses, bankRows, settings]) => {
        if (!active) return;
        const warehouseRows = allWarehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id));
        set({ products: productRows, customers: people, warehouses: warehouseRows, banks: bankRows, company: settings });
        const warehouse = settings?.defaultWarehouseId || warehouseRows[0]?.id || "";
        set({ warehouseId: warehouseRows.some((row) => row.id === warehouse) ? warehouse : warehouseRows[0]?.id ?? "" });
        const customer = settings?.defaultCustomerId || people[0]?.id || "";
        set({ customerId: people.some((row) => row.id === customer) ? customer : people[0]?.id ?? "", ready: true });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        set({ error: cause instanceof Error ? cause.message : t("somethingWrong"), ready: true });
      });
    return () => {
      active = false;
    };
  }, [access, t, set]);

  useEffect(() => {
    set(({ payments: current }) => {
      if (current.length !== 1 || current[0].touched) return { payments: current };
      const next = grandTotal > 0 ? grandTotal.toFixed(2) : "";
      if (current[0].amount === next) return { payments: current };
      return { payments: [{ ...current[0], amount: next }] };
    });
  }, [grandTotal, set]);

  useEffect(() => {
    writePosDisplay({
      company: company?.company || "Zemen Stock",
      customer: customerName,
      lines: priced.map((line) => ({ id: line.productId, name: line.name, qty: line.qty, total: line.subtotal })),
      total: grandTotal,
      received: settlement.tendered,
      change: settlement.change,
      reference: saved,
      updatedAt: Date.now(),
    });
  }, [company?.company, customerName, grandTotal, priced, saved, settlement]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = needle
      ? products.filter((product) => `${product.name} ${product.code} ${product.genericName ?? ""}`.toLowerCase().includes(needle))
      : products;
    return rows.slice(0, 48);
  }, [products, query]);

  function warn(message: string, mark: string) {
    set({ notice: message });
    if (overAlert.current === mark) return;
    overAlert.current = mark;
    window.alert(message);
  }

  function addProduct(product: Product) {
    set({ saved: null });
    if (!warehouseId) {
      warn(t("chooseWarehouseFirst"), "warehouse");
      return;
    }
    const available = Math.max(onHand(product), 0);
    const existing = lines.find((line) => line.productId === product.id);
    const nextQty = round2((existing?.qty ?? 0) + 1);
    if (!allowNegative && nextQty > available + 0.0001) {
      const message =
        available <= 0
          ? t("productNoQtyInWarehouse").replace("{name}", product.name).replace("{warehouse}", warehouseName)
          : t("onlyQtyAvailable").replace("{qty}", available.toFixed(2)).replace("{warehouse}", warehouseName);
      warn(message, `${product.id}:${available}`);
      if (existing && available > 0 && existing.qty !== available) {
        set(({ lines: current }) => ({ lines: current.map((line) => (line.productId === product.id ? { ...line, qty: available } : line)) }));
      }
      return;
    }
    overAlert.current = "";
    set({ notice: null });
    set(({ lines: current }) => {
      const row = current.find((line) => line.productId === product.id);
      if (row) return { lines: current.map((line) => (line.productId === product.id ? { ...line, qty: nextQty } : line)) };
      return { lines: [
        ...current,
        {
          productId: product.id,
          name: product.name,
          code: product.code,
          unit: product.salesUnit || product.unit,
          qty: 1,
          unitPrice: product.price,
        },
      ] };
    });
    set({ query: "" });
    searchRef.current?.focus();
  }

  function setQty(productId: string, raw: number) {
    const product = catalog.get(productId);
    const available = product ? Math.max(onHand(product), 0) : 0;
    let next = Number.isFinite(raw) ? raw : 0;
    if (product && !allowNegative && next > available) {
      const message = t("onlyQtyAvailable").replace("{qty}", available.toFixed(2)).replace("{warehouse}", warehouseName);
      warn(message, `${productId}:${available}`);
      next = available;
    } else {
      set({ notice: null });
      if (overAlert.current.startsWith(`${productId}:`)) overAlert.current = "";
    }
    next = round2(Math.max(next, 0));
    set(({ lines: current }) => ({ lines: current.map((line) => (line.productId === productId ? { ...line, qty: next } : line)) }));
    return next;
  }

  function chooseWarehouse(nextId: string) {
    set({ warehouseId: nextId });
    if (allowNegative) return;
    const name = warehouses.find((warehouse) => warehouse.id === nextId)?.name ?? "";
    set(({ lines: current }) => ({ lines: current.flatMap((line) => {
        const product = catalog.get(line.productId);
        const available = product?.stocks.find((stock) => stock.warehouseId === nextId)?.qty ?? 0;
        if (available <= 0) return [];
        return [{ ...line, qty: Math.min(line.qty, available) }];
      }) }));
    if (name) set({ notice: null });
  }

  function updatePaymentAmount(key: string, raw: string) {
    set(({ payments: current }) => ({ payments: current.map((item) => {
        if (item.key !== key) return item;
        if (item.accountId === "cash") return { ...item, amount: raw, touched: true };
        const others = current.filter((row) => row.key !== key);
        const room = settlePayments(others, grandTotal).due;
        const typed = Number(raw);
        if (raw !== "" && Number.isFinite(typed) && typed > room + 0.001) return { ...item, amount: room.toFixed(2), touched: true };
        return { ...item, amount: raw, touched: true };
      }) }));
  }

  function addAccount() {
    if (settlement.due <= 0.001) return;
    const used = new Set(payments.map((row) => row.accountId));
    const nextBank = transferBanks.find((bank) => !used.has(bank.id))?.id ?? "cash";
    set(({ payments: current }) => ({ payments: [...current, { key: `pay-${Date.now()}`, accountId: nextBank, amount: settlement.due.toFixed(2), touched: true }] }));
  }

  function searchSubmit(event: FormEvent) {
    event.preventDefault();
    const needle = query.trim().toLowerCase();
    if (!needle) return;
    const exact = products.find((product) => product.code.trim().toLowerCase() === needle || product.name.trim().toLowerCase() === needle);
    if (exact) addProduct(exact);
    else if (matches.length === 1) addProduct(matches[0]);
  }

  async function checkout() {
    set({ error: null });
    if (!priced.some((line) => line.qty > 0)) {
      set({ error: t("addAtLeastOneProduct") });
      return;
    }
    if (!customerId) {
      set({ error: t("chooseCustomer") });
      return;
    }
    if (!warehouseId) {
      set({ error: t("chooseWarehouseFirst") });
      return;
    }
    if (settlement.over) {
      set({ error: t("posShort") });
      return;
    }
    const paymentStatus = settlement.paid <= 0.001 ? "pending" : settlement.due <= 0.001 ? "paid" : "partial";
    set({ pending: true });
    try {
      const sale = await createSale({
        partyId: customerId,
        warehouseId,
        discount: safeDiscount,
        paymentStatus,
        paymentMethod: settlement.legs.length === 1 ? settlement.legs[0].paymentMethod : null,
        bankId: settlement.legs.length === 1 ? settlement.legs[0].bankId : null,
        paidAmount: settlement.paid,
        fulfillmentStatus: "completed",
        notes: note.trim() || null,
        date: todayInput(),
        payments: paymentStatus === "pending" ? [] : settlement.legs,
        lines: priced.filter((line) => line.qty > 0).map((line) => ({
          productId: line.productId,
          qty: line.qty,
          unit: line.unit,
          unitPrice: line.unitPrice,
          discount: 0,
          tax: line.tax,
          taxType: line.taxType,
        })),
      });
      set({ saved: sale.reference, lines: [], discount: 0, note: "", notice: null, payments: [blankPayment()] });
      const fresh = await getProducts().catch(() => null);
      if (fresh) set({ products: fresh });
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("somethingWrong") });
    } finally {
      set({ pending: false });
    }
  }

  if (!ready) return <p className="text-sm text-zinc-500">{t("loadingForm")}</p>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="rounded-2xl border border-[#e6e8ef] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
        <form onSubmit={searchSubmit}>
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-200">
            {t("product")}
            <input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(event) => set({ query: event.target.value })}
              placeholder={t("scanSearchProduct")}
              className="mt-1 h-11 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm text-zinc-800 outline-none dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100"
            />
          </label>
        </form>
        {notice ? (
          <p role="alert" className="mt-3 rounded-md bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-600">
            {notice}
          </p>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {matches.map((product) => {
            const stock = warehouseId ? onHand(product) : product.totalQty;
            const src = imageSrc(productImages(product)[0] ?? null);
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => addProduct(product)}
                className="flex flex-col rounded-xl border border-[#e6e8ef] bg-[#f7f8fb] p-3 text-left hover:border-[var(--theme)] dark:border-white/10 dark:bg-[#12151c]"
              >
                {src ? <img src={src} alt="" className="mb-2 h-16 w-full rounded-md object-cover" /> : null}
                <span className="line-clamp-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">{product.name}</span>
                <span className="mt-1 text-xs text-zinc-400">{product.code}</span>
                <span className="mt-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">{money(product.price)}</span>
                <span className={`mt-1 text-xs ${stock <= 0 ? "text-rose-500" : "text-zinc-500"}`}>
                  {t("posStock").replace("{qty}", stock.toFixed(2))}
                </span>
              </button>
            );
          })}
        </div>
        {matches.length === 0 ? <p className="mt-4 text-sm text-zinc-500">{t("noProductsYet")}</p> : null}
      </section>

      <aside className="rounded-2xl border border-[#e6e8ef] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">{t("pos")}</h1>
          {lines.length ? (
            <button
              type="button"
              onClick={() => {
                set({ lines: [], notice: null, payments: [blankPayment()] });
              }}
              className="text-sm text-zinc-500 hover:text-rose-500"
            >
              {t("clearItems")}
            </button>
          ) : null}
        </div>
        <label className="mt-3 block text-sm text-zinc-500">
          {t("customer")}
          <select value={customerId} onChange={(event) => set({ customerId: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-2 text-sm text-zinc-800 dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100">
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-sm text-zinc-500">
          {t("warehouse")}
          <select value={warehouseId} onChange={(event) => chooseWarehouse(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-2 text-sm text-zinc-800 dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100">
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-4 space-y-3">
          {priced.length === 0 ? <p className="text-sm text-zinc-500">{t("posEmpty")}</p> : null}
          {priced.map((line) => (
            <div key={line.productId} className="rounded-xl border border-[#e6e8ef] p-3 dark:border-white/10">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{line.name}</p>
                  <p className="text-xs text-zinc-400">{line.code}</p>
                </div>
                <button type="button" onClick={() => set(({ lines: current }) => ({ lines: current.filter((item) => item.productId !== line.productId) }))} className="text-xs text-rose-500">
                  {t("remove")}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={line.qty}
                  onChange={(event) => {
                    const typed = event.target.value === "" ? 0 : Number(event.target.value);
                    const next = setQty(line.productId, Number.isFinite(typed) ? typed : 0);
                    event.currentTarget.value = String(next);
                  }}
                  className="h-9 w-24 rounded-md border border-[#e4e6ee] bg-white px-2 text-sm dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100"
                />
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{money(line.subtotal)}</span>
              </div>
            </div>
          ))}
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between text-zinc-500">
            <dt>{t("subtotal")}</dt>
            <dd>{money(subtotal)}</dd>
          </div>
          {charges ? (
            <div className="flex items-center justify-between gap-3 text-zinc-500">
              <dt>{t("discount")}</dt>
              <dd>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(event) => set({ discount: Number(event.target.value) || 0 })}
                  className="h-9 w-24 rounded-md border border-[#e4e6ee] bg-white px-2 text-right text-sm dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100"
                />
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-semibold text-zinc-800 dark:text-zinc-100">
            <dt>{t("grandTotal")}</dt>
            <dd>{money(grandTotal)}</dd>
          </div>
        </dl>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">{t("payments")}</span>
            {grandTotal > 0 && settlement.due > 0.001 ? (
              <button type="button" onClick={addAccount} className="text-sm font-semibold text-[var(--theme)]">
                {t("addAccount")}
              </button>
            ) : null}
          </div>
          {payments.map((row) => (
            <div key={row.key} className="space-y-2 rounded-xl border border-[#e6e8ef] p-3 dark:border-white/10">
              <label className="block text-sm text-zinc-500">
                {t("paymentMethod")}
                <select
                  value={row.accountId}
                  onChange={(event) =>
                    set(({ payments: current }) => ({ payments: current.map((item) => (item.key === row.key ? { ...item, accountId: event.target.value, touched: true } : item)) }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-2 text-sm text-zinc-800 dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100"
                >
                  <option value="cash">{t("cash")}</option>
                  {transferBanks.map((bank) => (
                    <option key={bank.id} value={bank.id}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm text-zinc-500">
                {t("amount")}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.amount}
                  onChange={(event) => updatePaymentAmount(row.key, event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-2 text-sm dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100"
                />
              </label>
              {payments.length > 1 ? (
                <button type="button" onClick={() => set(({ payments: current }) => ({ payments: current.filter((item) => item.key !== row.key) }))} className="text-sm text-rose-500">
                  {t("removePayment")}
                </button>
              ) : null}
            </div>
          ))}
          <div className="flex justify-between text-sm text-zinc-600 dark:text-zinc-300">
            <span>{t("due")}</span>
            <span>{money(settlement.due)}</span>
          </div>
          {settlement.change > 0 ? (
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
              {t("posChange")} {money(settlement.change)}
            </p>
          ) : null}
        </div>
        <label className="mt-3 block text-sm text-zinc-500">
          {t("note")}
          <input value={note} onChange={(event) => set({ note: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-2 text-sm dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-100" />
        </label>
        {saved ? <p className="mt-3 text-sm font-medium text-emerald-600">{t("posSaved").replace("{reference}", saved)}</p> : null}
        {error ? (
          <p role="alert" className="mt-3 text-sm font-medium text-rose-600">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          disabled={pending || lines.length === 0}
          onClick={() => void checkout()}
          className="mt-4 h-12 w-full rounded-md bg-[var(--theme)] text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? t("submit") : `${t("posPay")} ${money(grandTotal)}`}
        </button>
      </aside>
    </div>
  );
}

function linePayable(qty: number, unitPrice: number, product: Product | undefined, enabled: boolean) {
  const gross = round2(Math.max(qty, 0) * Math.max(unitPrice, 0));
  if (!enabled || !product) return { tax: 0, taxType: "exclusive" as const, subtotal: gross };
  const taxType = product.taxType === "inclusive" ? "inclusive" : "exclusive";
  const rate = Math.max(Number(product.orderTax) || 0, 0) / 100;
  const tax = taxType === "inclusive" ? round2(rate === 0 ? 0 : gross - gross / (1 + rate)) : round2(gross * rate);
  return { tax, taxType, subtotal: taxType === "inclusive" ? gross : round2(gross + tax) };
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function settlePayments(rows: PosPayment[], grandTotal: number) {
  let left = round2(Math.max(grandTotal, 0));
  let change = 0;
  let tendered = 0;
  let over = false;
  const legs: { paymentMethod: "cash" | "bank"; amount: number; bankId: string | null }[] = [];
  for (const row of rows) {
    const amount = round2(Number(row.amount) || 0);
    if (amount <= 0) continue;
    tendered = round2(tendered + amount);
    if (row.accountId === "cash") {
      const applied = round2(Math.min(amount, left));
      change = round2(change + amount - applied);
      left = round2(left - applied);
      if (applied > 0) legs.push({ paymentMethod: "cash", amount: applied, bankId: null });
    } else if (amount > left + 0.001) {
      over = true;
    } else {
      legs.push({ paymentMethod: "bank", amount, bankId: row.accountId });
      left = round2(left - amount);
    }
  }
  const due = round2(Math.max(left, 0));
  return { legs, due, change, tendered, over, paid: round2(Math.max(grandTotal, 0) - due) };
}

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
