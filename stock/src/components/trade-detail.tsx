"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/trade-list";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { Trade, getPurchase, getSale, money } from "@/lib/api";
import { usePageStore } from "@/lib/use-page-store";

export function TradeDetail({ kind, id }: { kind: "purchase" | "sale"; id: string }) {
  const { t } = useAppearance();
  const access = useAccess();
  const purchase = kind === "purchase";
  const [{ document, error }, set] = usePageStore(() => ({
    document: null as Trade | null,
    error: null as string | null,
  }));

  useEffect(() => {
    let active = true;
    (purchase ? getPurchase(id) : getSale(id))
      .then((row) => {
        if (active) set({ document: row });
      })
      .catch((cause: unknown) => {
        if (active) set({ error: cause instanceof Error ? cause.message : t("couldNotLoadThisRecord") });
      });
    return () => {
      active = false;
    };
  }, [id, purchase, t, set]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!document || !access.ready) return <p className="text-sm text-zinc-400">{t("loading")}</p>;
  if (!access.canSeeRecord({ module: purchase ? "purchases" : "sales", warehouseId: document.warehouseId, createdById: document.createdById })) {
    return <NotAuthorized />;
  }

  const fulfillmentLabel =
    document.fulfillmentStatus === "delivered" || document.fulfillmentStatus === "completed"
      ? t("completed")
      : document.fulfillmentStatus === "received"
        ? t("received")
        : document.fulfillmentStatus === "ordered"
          ? t("ordered")
          : t("pending");

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-zinc-400">{purchase ? t("purchaseDoc") : t("saleDoc")}</p>
            <h1 className="text-xl font-semibold text-zinc-800">{document.reference}</h1>
          </div>
          <Link
            href={purchase ? "/purchases" : "/sales"}
            className="inline-flex items-center justify-center rounded-md border border-[#b7ebc9] bg-[#f3fbf6] px-3 py-2 text-sm font-medium text-[#3dbe74] sm:py-1.5"
          >
            {t("back")}
          </Link>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label={purchase ? t("supplier") : t("customer")} value={document.partyName} />
          <Item label={t("warehouse")} value={document.warehouseName} />
          <Item label={t("date")} value={document.date || document.createdAt.slice(0, 10)} />
          <Item label={t("status")} value={fulfillmentLabel} />
          <Item label={t("payment")} value={<StatusPill status={document.paymentStatus} />} />
          <Item label={t("description")} value={document.notes || "—"} />
          <Item
            label={t("method")}
            value={
              document.paymentMethod === "bank"
                ? document.bankName ?? t("bank")
                : document.paymentMethod === "cash"
                  ? t("cash")
                  : "—"
            }
          />
          <Item label={t("subtotal")} value={money(document.subtotal)} />
          <Item label={t("totalDiscount")} value={money(document.discount)} />
          <Item label={t("total")} value={money(document.grandTotal)} />
          <Item label={t("paid")} value={money(document.paidAmount)} />
          <Item label={t("due")} value={money(document.due)} />
        </dl>
      </section>
      <DataTable
        title={t("products")}
        rows={document.lines}
        getRowId={(line) => line.key}
        searchText={(line) => `${line.productName} ${line.productCode}`}
        columns={[
          { id: "code", header: t("code"), sortable: true, sortValue: (line) => line.productCode, cell: (line) => line.productCode },
          { id: "name", header: t("product"), sortable: true, sortValue: (line) => line.productName, cell: (line) => line.productName },
          { id: "unit", header: t("unit"), sortable: true, sortValue: (line) => line.unit, cell: (line) => line.unit || "—" },
          { id: "qty", header: t("quantity"), sortable: true, sortValue: (line) => line.qty, cell: (line) => line.qty.toFixed(2) },
          {
            id: "price",
            header: purchase ? t("cost") : t("price"),
            sortable: true,
            sortValue: (line) => line.unitPrice,
            cell: (line) => money(line.unitPrice),
          },
          { id: "discount", header: t("discount"), sortable: true, sortValue: (line) => line.discount, cell: (line) => money(line.discount ?? 0) },
          {
            id: "tax",
            header: t("tax"),
            sortable: true,
            sortValue: (line) => line.tax,
            cell: (line) => `${money(line.tax ?? 0)} ${line.taxType === "inclusive" ? t("inclusive") : t("exclusive")}`,
          },
          { id: "total", header: t("total"), sortable: true, sortValue: (line) => line.lineTotal, cell: (line) => money(line.lineTotal) },
        ]}
      />
    </div>
  );
}

function Item({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-zinc-700">{value}</dd>
    </div>
  );
}