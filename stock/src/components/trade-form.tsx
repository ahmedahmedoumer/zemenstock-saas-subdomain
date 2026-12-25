"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BankPaymentFields } from "@/components/bank-payment-fields";
import { NotAuthorized, useAccess } from "@/lib/access";
import { CloseIcon } from "@/components/data-table";
import {
  Bank,
  PaymentMethod,
  PaymentStatus,
  Person,
  Product,
  Trade,
  Warehouse,
  createPerson,
  createPurchase,
  createSale,
  createWarehouse,
      getPeople,
  getProducts,
  getPurchase,
  getSale,
  getStoreOrder,
  getStoreSettings,
    money,
  nextPurchaseReference,
  nextSaleReference,
  updatePurchase,
  updateSale,
  updateStoreOrderStatus,
  uploadPayslip,
  withPayslip,
} from "@/lib/api";
import { pushAlert } from "@/lib/alerts";
import { cachedWarehouses, cachedBanks, cachedCompanySettings, forget, queryKeys } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";
import { takeSaleDraft } from "@/lib/sale-draft";
import { storefrontEnabled } from "@/lib/storefront";

type DraftLine = {
  productId: string;
  name: string;
  code: string;
  brand: string;
  category: string;
  unit: string;
  qty: number;
  unitPrice: number;
  discount: number;
  tax: number;
  taxType: "inclusive" | "exclusive";
};

type PayLeg = {
  key: string;
  method: PaymentMethod;
  amount: string;
  bankId: string;
  file: File | null;
};

const fieldClass =
  "h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm text-zinc-800 outline-none focus:border-[var(--theme)]";

export function TradeForm({
  kind,
  documentId,
  orderId,
  productId: seedProductId,
  warehouseId: seedWarehouseId,
  initialFulfillment,
  heading,
}: {
  kind: "purchase" | "sale";
  documentId?: string;
  orderId?: string;
  productId?: string;
  warehouseId?: string;
  initialFulfillment?: "pending" | "ordered" | "delivered" | "completed";
  heading?: string;
}) {
  const access = useAccess();
  const { t } = useAppearance();
  const purchase = kind === "purchase";
  const router = useRouter();
  const [parties, setParties] = useState<Person[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [reference, setReference] = useState("");
  const [partyId, setPartyId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [query, setQuery] = useState("");
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(true);
  const [status, setStatus] = useState<PaymentStatus>("pending");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [bankId, setBankId] = useState("");
  const [payslip, setPayslip] = useState<File | null>(null);
  const [legs, setLegs] = useState<PayLeg[]>([{ key: "pay-1", method: "cash", amount: "", bankId: "", file: null }]);
  const [paidAmount, setPaidAmount] = useState(0);
  const [recordedPaid, setRecordedPaid] = useState(0);
  const [partyOpen, setPartyOpen] = useState(false);
  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [partyDraft, setPartyDraft] = useState({ name: "", phone: "", email: "" });
  const [warehouseName, setWarehouseName] = useState("");
  const [fulfillment, setFulfillment] = useState<"pending" | "ordered" | "delivered" | "completed" | "received">(
    purchase ? "received" : "completed",
  );
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayInput);
  const [originalStocked, setOriginalStocked] = useState(false);
  const [stockMessage, setStockMessage] = useState<string | null>(null);
  const overAlert = useRef("");
  const [allowNegativeSale, setAllowNegativeSale] = useState(false);
  const [originalWarehouseId, setOriginalWarehouseId] = useState("");
  const [originalQtys, setOriginalQtys] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [owned, setOwned] = useState<Trade | null>(null);
  const [linkedSaleId, setLinkedSaleId] = useState<string | null>(null);
  const editingId = documentId ?? linkedSaleId ?? undefined;

  useEffect(() => {
    let active = true;
    Promise.all([
      getPeople(purchase ? "supplier" : "customer"),
      cachedWarehouses(),
      cachedBanks(),
      getProducts(),
      documentId || (orderId && !purchase) ? Promise.resolve({ reference: "" }) : purchase ? nextPurchaseReference() : nextSaleReference(),
      cachedCompanySettings().catch(() => null),
      documentId
        ? purchase
          ? getPurchase(documentId)
          : getSale(documentId)
        : orderId && !purchase
          ? getStoreOrder(orderId).then((order) => getSale(order.saleId))
          : Promise.resolve(null),
    ])
      .then(async ([partyRows, warehouseRows, bankRows, productRows, next, company, existing]) => {
        if (!active) return;
        setParties(partyRows);
        setWarehouses(warehouseRows);
        setBanks(bankRows);
        setProducts(productRows);
        const useCharges = company?.taxDiscountEnabled !== false;
        setCharges(useCharges);
        setAllowNegativeSale(company?.allowNegativeSale === true);
        const transferBank = bankRows.find((bank) => bank.kind !== "cash")?.id ?? "";
        setBankId(transferBank);
        setLegs((current) => current.map((leg) => ({ ...leg, bankId: leg.bankId || transferBank })));
        if (existing) {
          if (!documentId && orderId) setLinkedSaleId(existing.id);
          setOwned(existing);
          setReference(existing.reference);
          setPartyId(existing.partyId);
          setWarehouseId(existing.warehouseId);
          setDiscount(existing.discount);
          setStatus(existing.paymentStatus);
          setRecordedPaid(existing.paidAmount);
          setMethod(existing.paymentMethod ?? "cash");
          setFulfillment(existing.fulfillmentStatus === "delivered" ? "completed" : existing.fulfillmentStatus);
          setNotes(existing.notes ?? "");
          setDate(existing.date || existing.createdAt.slice(0, 10));
          setOriginalStocked(
            existing.fulfillmentStatus === "delivered" ||
              existing.fulfillmentStatus === "completed" ||
              existing.fulfillmentStatus === "received",
          );
          setOriginalWarehouseId(existing.warehouseId);
          setOriginalQtys(Object.fromEntries(existing.lines.map((line) => [line.productId, line.qty])));
          setLines(
            existing.lines.map((line) => {
              const product = productRows.find((item) => item.id === line.productId);
              return {
                productId: line.productId,
                name: line.productName,
                code: line.productCode,
                brand: product?.brand ?? "",
                category: product?.category ?? "",
                unit: line.unit || (product ? tradeUnit(product, purchase) : ""),
                qty: line.qty,
                unitPrice: line.unitPrice,
                discount: line.discount ?? 0,
                tax: line.tax ?? 0,
                taxType: line.taxType === "inclusive" ? "inclusive" : "exclusive",
              };
            }),
          );
        } else {
          setReference(next.reference);
          const draft = purchase ? null : takeSaleDraft();
          const saleSettings = purchase || !storefrontEnabled() ? null : await getStoreSettings().catch(() => null);
          if (!purchase) setFulfillment(initialFulfillment === "delivered" ? "completed" : initialFulfillment ?? "completed");
          if (draft) {
            setPartyId(draft.partyId);
            setWarehouseId(draft.warehouseId);
            setDiscount(draft.discount);
            setLines(
              draft.lines.map((line) => {
                const product = productRows.find((item) => item.id === line.productId);
                const priced = product ? lineTax(line.qty, line.unitPrice, line.discount, product, useCharges) : { tax: 0, taxType: "exclusive" as const };
                return {
                  ...line,
                  brand: product?.brand ?? "",
                  category: product?.category ?? "",
                  unit: product ? tradeUnit(product, false) : "",
                  tax: priced.tax,
                  taxType: priced.taxType,
                };
              }),
            );
          } else {
            const preferredCustomer = purchase ? null : company?.defaultCustomerId;
            setPartyId(partyRows.find((person) => person.id === preferredCustomer)?.id ?? partyRows[0]?.id ?? "");
            const seedWarehouse = seedWarehouseId
              ? warehouseRows.find((warehouse) => warehouse.id === seedWarehouseId)
              : null;
            const preferred = seedWarehouse?.id || company?.defaultWarehouseId || saleSettings?.warehouse?.id;
            const match = warehouseRows.find((warehouse) => warehouse.id === preferred);
            setWarehouseId(match?.id ?? warehouseRows[0]?.id ?? "");
            const seedProduct = seedProductId ? productRows.find((item) => item.id === seedProductId) : null;
            if (seedProduct) {
              const unitPrice = purchase ? seedProduct.cost : seedProduct.price;
              setLines([
                {
                  productId: seedProduct.id,
                  name: seedProduct.name,
                  code: seedProduct.code,
                  brand: seedProduct.brand ?? "",
                  category: seedProduct.category ?? "",
                  unit: tradeUnit(seedProduct, purchase),
                  qty: 1,
                  unitPrice,
                  discount: 0,
                  ...lineTax(1, unitPrice, 0, seedProduct, useCharges),
                },
              ]);
            }
          }
        }
        setReady(true);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : t("couldNotOpenForm"));
      });
    return () => {
      active = false;
    };
  }, [documentId, initialFulfillment, orderId, purchase]);

  const seenWarehouse = useRef<string | null>(null);
  useEffect(() => {
    if (purchase || !ready || allowNegativeSale) return;
    if (seenWarehouse.current === null) {
      seenWarehouse.current = warehouseId;
      return;
    }
    if (seenWarehouse.current === warehouseId) return;
    seenWarehouse.current = warehouseId;
    const blocked: string[] = [];
    setLines((current) =>
      current.flatMap((line) => {
        const product = products.find((item) => item.id === line.productId);
        const available = product ? availableQty(product) : 0;
        if (available <= 0) {
          blocked.push(line.name);
          return [];
        }
        if (line.qty <= available) return [line];
        const qty = available;
        return [{ ...line, qty, ...(product ? lineTax(qty, line.unitPrice, charges ? line.discount : 0, product, charges) : {}) }];
      }),
    );
    if (blocked.length) {
      setStockMessage(
        (blocked.length === 1 ? t("stockRemovedSingular") : t("stockRemovedPlural"))
          .replace("{name}", blocked[0])
          .replace("{names}", blocked.join(", "))
          .replace("{warehouse}", selectedWarehouseLabel()),
      );
    } else {
      setStockMessage(null);
    }
  }, [allowNegativeSale, charges, purchase, ready, warehouseId]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter((product) =>
        [product.name, product.genericName, product.code].filter(Boolean).join(" ").toLowerCase().includes(needle),
      )
      .slice(0, 8);
  }, [products, query]);

  const subtotal = round2(lines.reduce((sum, line) => sum + lineAmounts(line).subtotal, 0));
  const safeDiscount = charges ? Math.min(Math.max(discount, 0), subtotal) : 0;
  const grandTotal = round2(subtotal - safeDiscount);
  const salePaid =
    status === "pending" ? 0 : status === "paid" && legs.length <= 1 ? grandTotal : round2(legs.reduce((sum, leg) => sum + Number(leg.amount || 0), 0));
  const paid = editingId ? recordedPaid : purchase ? (status === "paid" ? grandTotal : status === "partial" ? paidAmount : 0) : salePaid;
  const due = round2(grandTotal - paid);

  function selectedWarehouseLabel() {
    return warehouses.find((warehouse) => warehouse.id === warehouseId)?.name ?? t("selectedWarehouseFallback");
  }

  function availableQty(product: Product) {
    const onHand = product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
    if (!purchase && editingId && originalStocked && warehouseId === originalWarehouseId) {
      return round2(onHand + (originalQtys[product.id] ?? 0));
    }
    return onHand;
  }

  function deductsStock(status: string) {
    return status === "completed" || status === "delivered";
  }

  function addProduct(product: Product) {
    if (!purchase) {
      if (!warehouseId) {
        setStockMessage(t("chooseWarehouseFirst"));
        return;
      }
      if (lines.some((line) => line.productId === product.id)) {
        setStockMessage(t("productAlreadyOnSale").replace("{name}", product.name));
        return;
      }
      if (!allowNegativeSale && availableQty(product) <= 0) {
        const message = t("productNoQtyInWarehouse").replace("{name}", product.name).replace("{warehouse}", selectedWarehouseLabel());
        setStockMessage(message);
        window.alert(message);
        return;
      }
    }
    setStockMessage(null);
    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id);
      const max = !purchase && !allowNegativeSale ? Math.max(availableQty(product), 0) : Number.POSITIVE_INFINITY;
      if (existing) {
        const qty = Math.min(round2(existing.qty + 1), max);
        if (qty === existing.qty) {
          const message = t("onlyQtyAvailable").replace("{qty}", max.toFixed(2)).replace("{warehouse}", selectedWarehouseLabel());
          setStockMessage(message);
          window.alert(message);
          return current;
        }
        return current.map((line) => {
          if (line.productId !== product.id) return line;
          return { ...line, qty, ...lineTax(qty, line.unitPrice, charges ? line.discount : 0, product, charges) };
        });
      }
      const unitPrice = purchase ? product.cost : product.price;
      const qty = Math.min(1, max);
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          code: product.code,
          brand: product.brand ?? "",
          category: product.category ?? "",
          unit: tradeUnit(product, purchase),
          qty,
          unitPrice,
          discount: 0,
          ...lineTax(qty, unitPrice, 0, product, charges),
        },
      ];
    });
    setQuery("");
  }

  function changeSaleQty(productId: string, nextQty: number) {
    const product = products.find((item) => item.id === productId);
    if (!allowNegativeSale) {
      const available = product ? Math.max(availableQty(product), 0) : 0;
      if (!Number.isFinite(nextQty) || nextQty > available) {
        setStockMessage(t("onlyQtyAvailable").replace("{qty}", available.toFixed(2)).replace("{warehouse}", selectedWarehouseLabel()));
        nextQty = available;
      } else {
        setStockMessage(null);
      }
    } else {
      if (!Number.isFinite(nextQty)) nextQty = 0;
      setStockMessage(null);
    }
    setLines((current) =>
      current.map((item) =>
        item.productId === productId
          ? { ...item, qty: nextQty, ...(product ? lineTax(nextQty, item.unitPrice, charges ? item.discount : 0, product, charges) : {}) }
          : item,
      ),
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!lines.length) {
      setError(t("addAtLeastOneProduct"));
      return;
    }
    if (!purchase && !allowNegativeSale && deductsStock(fulfillment)) {
      const over = lines.find((line) => {
        const product = products.find((item) => item.id === line.productId);
        return !product || line.qty <= 0 || line.qty > availableQty(product);
      });
      if (over) {
        const product = products.find((item) => item.id === over.productId);
        const available = product ? availableQty(product) : 0;
        setStockMessage(
          available <= 0
            ? t("productNoQtyInWarehouse").replace("{name}", over.name).replace("{warehouse}", selectedWarehouseLabel())
            : t("productExceedsQty").replace("{name}", over.name).replace("{qty}", available.toFixed(2)).replace("{warehouse}", selectedWarehouseLabel()),
        );
        return;
      }
    }
    setPending(true);
    const body: Record<string, unknown> = {
      partyId,
      warehouseId,
      discount: safeDiscount,
      paymentStatus: status,
      paymentMethod: status === "pending" ? null : method,
      bankId: status !== "pending" && method === "bank" ? bankId : null,
      paidAmount: editingId ? recordedPaid : purchase ? (status === "partial" ? paidAmount : status === "paid" ? grandTotal : 0) : salePaid,
      fulfillmentStatus: fulfillment,
      notes: notes.trim() || null,
      date,
      lines: lines.map((line) => ({
        productId: line.productId,
        qty: line.qty,
        unit: line.unit,
        unitPrice: line.unitPrice,
        discount: lineAmounts(line).cut,
        tax: lineAmounts(line).tax,
        taxType: line.taxType,
      })),
    };
    try {
      let payload = body;
      if (!editingId && !purchase && status !== "pending") {
        const payments = await Promise.all(
          legs.map(async (leg) => {
            const amount = status === "paid" && legs.length === 1 ? grandTotal : Number(leg.amount);
            if (leg.method === "bank" && !leg.bankId) throw new Error(t("chooseBankTransfer"));
            const uploaded = leg.method === "bank" && leg.file ? await uploadPayslip(leg.file) : null;
            return {
              paymentMethod: leg.method,
              amount,
              bankId: leg.method === "bank" ? leg.bankId : null,
              payslipUrl: uploaded?.url ?? null,
            };
          }),
        );
        payload = {
          ...body,
          payments,
          paymentMethod: payments.length === 1 ? payments[0].paymentMethod : null,
          bankId: payments.length === 1 ? payments[0].bankId : null,
          paidAmount: round2(payments.reduce((sum, leg) => sum + leg.amount, 0)),
        };
      } else if (!editingId) {
        payload = await withPayslip(method, status === "pending" ? null : payslip, body);
      }
      if (editingId) {
        if (purchase) await updatePurchase(editingId, payload);
        else await updateSale(editingId, payload);
        if (orderId) await updateStoreOrderStatus(orderId, "confirmed");
      } else if (purchase) await createPurchase(payload);
      else await createSale(payload);
      if (orderId) pushAlert("success", t("saleSavedOrderConfirmed").replace("{reference}", reference));
      router.push(purchase ? "/purchases" : "/sales");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotSave"));
      setPending(false);
    }
  }

  const warehouseChoices = warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const title =
    heading ??
    (editingId
      ? purchase
        ? t("editPurchase")
        : t("editSale")
      : purchase
        ? t("createPurchase")
        : t("createSale"));
  const listHref = purchase ? "/purchases" : "/sales";
  const listLabel = purchase ? t("allPurchases") : t("allSales");
  if (!ready && !error) return <p className="text-sm text-zinc-400">{t("loadingForm")}</p>;
  if (
    editingId &&
    owned &&
    access.ready &&
    !access.canSeeRecord({ module: purchase ? "purchases" : "sales", warehouseId: owned.warehouseId, createdById: owned.createdById })
  ) {
    return <NotAuthorized />;
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold text-[#2c2c2c]">{title}</h1>
        <p className="text-sm text-zinc-400">
          <Link href={listHref} className="hover:text-[var(--theme)]">
            {listLabel}
          </Link>
          <span className="mx-2 text-zinc-300">|</span>
          <span>{title}</span>
        </p>
      </div>
      {orderId ? <p className="mb-3 text-sm text-zinc-500">{t("onlineSaleForOrder").replace("{reference}", reference)}</p> : null}
      <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
        <div className="trade-fields grid gap-4 lg:grid-cols-3">
          <label className="block">
            <FieldLabel required>{t("date")}</FieldLabel>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required className={fieldClass} />
          </label>
          <div>
            <div className="flex items-end gap-2">
              <label className="block min-w-0 flex-1">
                <FieldLabel required>{purchase ? t("supplier") : t("customer")}</FieldLabel>
                <select value={partyId} onChange={(event) => setPartyId(event.target.value)} required className={fieldClass}>
                  <option value="" disabled>
                    {purchase ? t("chooseSupplier") : t("chooseCustomer")}
                  </option>
                  {parties.map((party) => (
                    <option key={party.id} value={party.id}>
                      {party.name}
                    </option>
                  ))}
                </select>
              </label>
              <AddButton label={purchase ? t("addSupplier") : t("addCustomer")} onClick={() => setPartyOpen((open) => !open)} />
            </div>
            {partyOpen ? (
              <div className="mt-2 grid gap-2">
                <input
                  value={partyDraft.name}
                  onChange={(event) => setPartyDraft((current) => ({ ...current, name: event.target.value }))}
                  placeholder={t("name")}
                  className={fieldClass}
                />
                <input
                  value={partyDraft.phone}
                  onChange={(event) => setPartyDraft((current) => ({ ...current, phone: event.target.value }))}
                  placeholder={t("phone")}
                  className={fieldClass}
                />
                <input
                  value={partyDraft.email}
                  onChange={(event) => setPartyDraft((current) => ({ ...current, email: event.target.value }))}
                  placeholder={t("email")}
                  className={fieldClass}
                />
                <button
                  type="button"
                  className="h-10 rounded-md bg-[var(--theme)] text-sm text-white"
                  onClick={() => {
                    createPerson({
                      role: purchase ? "supplier" : "customer",
                      name: partyDraft.name,
                      phone: partyDraft.phone || null,
                      email: partyDraft.email || null,
                    })
                      .then((person) => {
                        setParties((current) => [...current, person]);
                        forget(["people"]);
                        setPartyId(person.id);
                        setPartyDraft({ name: "", phone: "", email: "" });
                        setPartyOpen(false);
                      })
                      .catch((cause: unknown) => {
                        setError(cause instanceof Error ? cause.message : t("couldNotAddPerson"));
                      });
                  }}
                >
                  {t("saveAndSelect")}
                </button>
              </div>
            ) : null}
          </div>
          <div>
            <div className="flex items-end gap-2">
              <label className="block min-w-0 flex-1">
                <FieldLabel required>{t("warehouse")}</FieldLabel>
                <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} required className={fieldClass}>
                  <option value="" disabled>
                    {t("chooseWarehouse")}
                  </option>
                  {warehouseChoices.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
                </select>
              </label>
              {purchase ? <AddButton label={t("addWarehouse")} onClick={() => setWarehouseOpen((open) => !open)} /> : null}
            </div>
            {warehouseOpen ? (
              <div className="mt-2 grid gap-2">
                <input
                  value={warehouseName}
                  onChange={(event) => setWarehouseName(event.target.value)}
                  placeholder={t("warehouseName")}
                  className={fieldClass}
                />
                <button
                  type="button"
                  className="h-10 rounded-md bg-[var(--theme)] text-sm text-white"
                  onClick={() => {
                    createWarehouse({ name: warehouseName })
                      .then((warehouse) => {
                        setWarehouses((current) => [...current, warehouse]);
                        forget(queryKeys.warehouses);
                        setWarehouseId(warehouse.id);
                        setWarehouseName("");
                        setWarehouseOpen(false);
                      })
                      .catch((cause: unknown) => {
                        setError(cause instanceof Error ? cause.message : t("couldNotAddWarehouse"));
                      });
                  }}
                >
                  {t("saveAndSelect")}
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="relative mt-5">
          <FieldLabel>{t("product")}</FieldLabel>
          <div className="flex h-11 items-center gap-2 rounded-md bg-[#f3f4f7] px-3">
            <SearchIcon />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("scanSearchProduct")}
              className="h-full w-full bg-transparent text-sm text-zinc-800 outline-none placeholder:text-zinc-400"
            />
          </div>
          {stockMessage ? (
            <p role="alert" className="mt-2 rounded-md bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-600">
              {stockMessage}
            </p>
          ) : null}
          {matches.length ? (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-[#e4e6ee] bg-white shadow-lg">
              {matches.map((product) => {
                const available = purchase ? product.totalQty : availableQty(product);
                const already = !purchase && lines.some((line) => line.productId === product.id);
                const blocked = !purchase && (available <= 0 || already);
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      onClick={() => addProduct(product)}
                      className={`flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#f7f8fb] ${blocked ? "text-zinc-400" : ""}`}
                    >
                      <span>
                        {product.name}
                        <span className="ml-2 text-zinc-400">{product.code}</span>
                      </span>
                      <span className={available <= 0 && !purchase ? "text-rose-500" : "text-zinc-400"}>
                        {purchase
                          ? t("onHandQty").replace("{qty}", available.toFixed(2))
                          : `${t("qtyInWarehouse").replace("{qty}", available.toFixed(2)).replace("{warehouse}", selectedWarehouseLabel())}${already ? t("addedMark") : ""}`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className="mt-4">
          <FieldLabel required>{t("orderItems")}</FieldLabel>
          <div className="line-editor overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="bg-[#d5d8e0] text-zinc-700">
                  <th className="px-3 py-2.5 font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">{t("product")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("unit")}</th>
                  <th className="px-3 py-2.5 font-medium">{purchase ? t("netUnitCost") : t("netUnitPrice")}</th>
                  <th className="px-3 py-2.5 font-medium">{purchase ? t("currentStock") : t("stockColumn")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("qty")}</th>
                  {charges ? <th className="px-3 py-2.5 font-medium">{t("discount")}</th> : null}
                  {charges ? <th className="px-3 py-2.5 font-medium">{t("tax")}</th> : null}
                  <th className="px-3 py-2.5 font-medium">{t("subtotal")}</th>
                  <th className="w-10 px-3 py-2.5 text-right">
                    {lines.length ? (
                      <button type="button" aria-label={t("clearItems")} onClick={() => setLines([])} className="text-zinc-500 hover:text-rose-500">
                        <CloseIcon />
                      </button>
                    ) : null}
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr className="line-empty">
                    <td colSpan={charges ? 10 : 8} className="line-span px-3 py-3 text-zinc-500">
                      {t("noDataAvailable")}
                    </td>
                  </tr>
                ) : (
                  lines.map((line, index) => {
                    const lineProduct = products.find((item) => item.id === line.productId);
                    const stock = lineProduct ? availableQty(lineProduct) : 0;
                    const cap = !purchase && !allowNegativeSale && lineProduct ? stock : undefined;
                    return (
                      <tr key={line.productId} className="border-b border-[#f0f1f5]">
                        <td className="line-index px-3 py-2">{index + 1}</td>
                        <td className="line-name px-3 py-2">
                          {line.name}
                          <span className="ml-2 text-xs text-zinc-400">{line.code}</span>
                        </td>
                        <td data-label={t("unit")} className="px-3 py-2">{line.unit || "—"}</td>
                        <td data-label={purchase ? t("netUnitCost") : t("netUnitPrice")} className="px-3 py-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(event) => {
                              const unitPrice = Number(event.target.value);
                              setLines((current) =>
                                current.map((item) =>
                                  item.productId === line.productId
                                    ? { ...item, unitPrice, ...(lineProduct ? lineTax(item.qty, unitPrice, charges ? item.discount : 0, lineProduct, charges) : {}) }
                                    : item,
                                ),
                              );
                            }}
                            className="h-9 w-28 rounded-md border border-[#e4e6ee] px-2"
                          />
                        </td>
                        <td data-label={purchase ? t("currentStock") : t("stockColumn")} className="px-3 py-2">{stock.toFixed(2)}</td>
                        <td data-label={t("qty")} className="px-3 py-2">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            max={cap}
                            value={line.qty}
                            onChange={(event) => {
                              const typed = event.target.value === "" ? 0 : Number(event.target.value);
                              if (!purchase) {
                                const finite = Number.isFinite(typed) ? typed : 0;
                                const max = Math.max(stock, 0);
                                const over = !allowNegativeSale && finite > max;
                                const nextQty = over ? max : finite;
                                event.currentTarget.value = String(nextQty);
                                changeSaleQty(line.productId, nextQty);
                                if (over) {
                                  const message = t("onlyQtyAvailable").replace("{qty}", max.toFixed(2)).replace("{warehouse}", selectedWarehouseLabel());
                                  setStockMessage(message);
                                  const mark = `${line.productId}:${max}`;
                                  if (overAlert.current !== mark) {
                                    overAlert.current = mark;
                                    window.alert(message);
                                  }
                                } else if (overAlert.current.startsWith(`${line.productId}:`)) {
                                  overAlert.current = "";
                                }
                              } else {
                                const nextQty = Number.isFinite(typed) ? typed : 0;
                                setLines((current) =>
                                  current.map((item) =>
                                    item.productId === line.productId
                                      ? { ...item, qty: nextQty, ...(lineProduct ? lineTax(nextQty, item.unitPrice, charges ? item.discount : 0, lineProduct, charges) : {}) }
                                      : item,
                                  ),
                                );
                              }
                            }}
                            className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                          />
                          {!purchase && stockMessage && cap != null && line.qty >= cap ? (
                            <p role="alert" className="mt-1 w-44 text-xs font-semibold text-rose-600">{stockMessage}</p>
                          ) : null}
                        </td>
                        {charges ? <><td data-label={t("discount")} className="px-3 py-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.discount}
                            onChange={(event) => {
                              const discount = Number(event.target.value);
                              setLines((current) =>
                                current.map((item) =>
                                  item.productId === line.productId
                                    ? { ...item, discount, ...(lineProduct ? lineTax(item.qty, item.unitPrice, discount, lineProduct, charges) : {}) }
                                    : item,
                                ),
                              );
                            }}
                            className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                          />
                        </td>
                        <td data-label={t("tax")} className="px-3 py-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.tax}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.productId === line.productId ? { ...item, tax: Number(event.target.value) } : item,
                                ),
                              )
                            }
                            className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                          />
                          <span className="mt-1 block text-xs text-zinc-400">{line.taxType === "inclusive" ? t("inclusiveLabel") : t("exclusiveLabel")}</span>
                        </td></> : null}
                        <td data-label={t("subtotal")} className="px-3 py-2">{money(lineAmounts(line).subtotal)}</td>
                        <td className="line-remove px-3 py-2 text-right">
                          <button
                            type="button"
                            aria-label={t("remove")}
                            onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))}
                            className="text-zinc-400 hover:text-rose-500"
                          >
                            <CloseIcon />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="trade-summary mt-4 flex justify-end">
          <table className="w-full max-w-xs border border-[#eceff3] text-sm">
            <tbody>
              <SummaryRow label={t("subtotal")} value={money(subtotal)} />
              {charges ? <SummaryRow label={t("discount")} value={money(safeDiscount)} /> : null}
              <SummaryRow label={t("grandTotal")} value={money(grandTotal)} strong />
              <SummaryRow label={t("paid")} value={money(status === "partial" ? paidAmount : paid)} />
              <SummaryRow label={t("due")} value={money(Math.max(due, 0))} />
            </tbody>
          </table>
        </div>
        <div className="trade-fields mt-5 grid gap-4 lg:grid-cols-3">
          {charges ? <label className="block">
            <FieldLabel>{t("discount")}</FieldLabel>
            <span className="flex h-10 overflow-hidden rounded-md border border-[#e4e6ee]">
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(event) => setDiscount(Number(event.target.value))}
                className="min-w-0 flex-1 px-3 text-sm outline-none"
              />
              <span className="flex w-10 items-center justify-center border-l border-[#e4e6ee] bg-[#f7f8fb] text-sm text-zinc-500">$</span>
            </span>
          </label> : null}
          <label className="block">
            <FieldLabel required>{t("status")}</FieldLabel>
            <select
              value={fulfillment}
              onChange={(event) => setFulfillment(event.target.value as typeof fulfillment)}
              className={fieldClass}
            >
              {purchase ? <option value="received">{t("received")}</option> : <option value="completed">{t("completed")}</option>}
              <option value="pending">{t("pending")}</option>
              <option value="ordered">{t("ordered")}</option>
            </select>
          </label>
          {editingId ? (
            <p className="self-end text-sm text-zinc-500">{t("paymentsStayOnList")}</p>
          ) : (
            <label className="block">
            <FieldLabel>{t("paymentStatus")}</FieldLabel>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as PaymentStatus)}
              className={fieldClass}
            >
              <option value="pending">{t("pending")}</option>
              <option value="partial">{t("partial")}</option>
              <option value="paid">{t("paid")}</option>
            </select>
          </label>
          )}
          {!editingId && purchase && status !== "pending" ? (
            <label className="block">
              <span className="mb-1.5 block text-sm text-zinc-500">{t("paymentMethod")}</span>
              <select
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                className={fieldClass}
              >
                <option value="cash">{t("cash")}</option>
                <option value="bank">{t("bank")}</option>
              </select>
            </label>
          ) : null}
          {!editingId && purchase && status !== "pending" && method === "bank" ? (
            <div className="sm:col-span-2">
              <BankPaymentFields banks={banks} bankId={bankId} onBankId={setBankId} onFile={setPayslip} />
            </div>
          ) : null}
          {!editingId && !purchase && status !== "pending" ? (
            <div className="space-y-3 sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-zinc-500">{t("payments")}</span>
                <button
                  type="button"
                  className="text-sm font-medium text-[var(--theme)]"
                  onClick={() =>
                    setLegs((current) => [
                      ...current,
                      { key: `pay-${Date.now()}`, method: "bank", amount: "", bankId: banks.find((bank) => bank.kind !== "cash")?.id ?? "", file: null },
                    ])
                  }
                >
                  {t("addAnotherPayment")}
                </button>
              </div>
              {legs.map((leg) => (
                <div key={leg.key} className="grid gap-3 rounded-xl border border-zinc-200 p-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-sm text-zinc-500">{t("method")}</span>
                    <select
                      value={leg.method}
                      onChange={(event) =>
                        setLegs((current) =>
                          current.map((item) => (item.key === leg.key ? { ...item, method: event.target.value as PaymentMethod } : item)),
                        )
                      }
                      className={fieldClass}
                    >
                      <option value="cash">{t("cash")}</option>
                      <option value="bank">{t("transfer")}</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm text-zinc-500">{t("amount")}</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={status === "paid" && legs.length === 1 ? grandTotal : leg.amount}
                      readOnly={status === "paid" && legs.length === 1}
                      onChange={(event) =>
                        setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, amount: event.target.value } : item)))
                      }
                      className={fieldClass}
                    />
                  </label>
                  {leg.method === "bank" ? (
                    <div className="sm:col-span-2">
                      <BankPaymentFields
                        banks={banks}
                        bankId={leg.bankId}
                        onBankId={(id) => setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, bankId: id } : item)))}
                        onFile={(file) => setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, file } : item)))}
                      />
                    </div>
                  ) : null}
                  {legs.length > 1 ? (
                    <button
                      type="button"
                      className="text-left text-sm text-rose-500"
                      onClick={() => setLegs((current) => current.filter((item) => item.key !== leg.key))}
                    >
                      {t("removePayment")}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {!editingId && status === "partial" ? (
            <label className="block">
              <span className="mb-1.5 block text-sm text-zinc-500">{t("amountPaid")}</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={paidAmount}
                onChange={(event) => setPaidAmount(Number(event.target.value))}
                className={fieldClass}
              />
            </label>
          ) : null}
        </div>
        <label className="mt-4 block">
          <FieldLabel>{t("note")}</FieldLabel>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={4}
            placeholder={t("notePlaceholder")}
            className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm text-zinc-800 outline-none focus:border-[var(--theme)]"
          />
        </label>
        {error ? <p className="mt-4 text-sm text-rose-500">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? t("saving") : t("submit")}
        </button>
      </section>
    </form>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--theme)] text-lg leading-none text-white"
    >
      +
    </button>
  );
}

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <span className="mb-1.5 block text-sm font-medium text-zinc-700">
      {children}
      {required ? <span className="text-rose-500"> *</span> : null}
    </span>
  );
}

function SummaryRow({ label, value, strong }: { label: React.ReactNode; value: string; strong?: boolean }) {
  return (
    <tr className="border-b border-[#eceff3] last:border-0">
      <td className="bg-[#f7f8fb] px-3 py-2 text-zinc-600">{label}</td>
      <td className={`px-3 py-2 text-right ${strong ? "font-semibold text-zinc-900" : "text-zinc-700"}`}>{value}</td>
    </tr>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function tradeUnit(product: Product, purchase: boolean) {
  const unit = purchase ? product.purchaseUnit : product.salesUnit;
  return unit || product.unit;
}

function lineTax(qty: number, unitPrice: number, discount: number, product: Product, enabled = true) {
  if (!enabled) return { tax: 0, taxType: "exclusive" as const, discount: 0 };
  const gross = round2(Math.max(qty, 0) * Math.max(unitPrice, 0));
  const cut = Math.min(Math.max(discount || 0, 0), gross);
  const net = round2(gross - cut);
  const taxType = product.taxType === "inclusive" ? "inclusive" : "exclusive";
  const rate = Math.max(Number(product.orderTax) || 0, 0) / 100;
  const tax = taxType === "inclusive" ? round2(rate === 0 ? 0 : net - net / (1 + rate)) : round2(net * rate);
  return { tax, taxType } as const;
}

function lineAmounts(line: { qty: number; unitPrice: number; discount: number; tax: number; taxType: "inclusive" | "exclusive" }) {
  const gross = round2(Math.max(line.qty, 0) * Math.max(line.unitPrice, 0));
  const cut = Math.min(Math.max(line.discount || 0, 0), gross);
  const net = round2(gross - cut);
  const tax = round2(Math.max(line.tax || 0, 0));
  const subtotal = line.taxType === "inclusive" ? net : round2(net + tax);
  return { gross, cut, net, tax, subtotal };
}
