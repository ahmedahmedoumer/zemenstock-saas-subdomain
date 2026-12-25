"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/trade-list";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { ReturnKind, StockReturn, getReturn, money } from "@/lib/api";
import { usePageStore } from "@/lib/use-page-store";

export function ReturnDetail({ kind, id }: { kind: ReturnKind; id: string }) {
  const { t } = useAppearance();
  const access = useAccess();
  const sale = kind === "sale";
  const listHref = sale ? "/sales-return" : "/purchases-return";
  const [{ document, error }, set] = usePageStore(() => ({
    document: null as StockReturn | null,
    error: null as string | null,
  }));

  useEffect(() => {
    let active = true;
    getReturn(kind, id)
      .then((row) => {
        if (active) set({ document: row });
      })
      .catch((cause: unknown) => {
        if (active) set({ error: cause instanceof Error ? cause.message : t("couldNotLoadThisReturn") });
      });
    return () => {
      active = false;
    };
  }, [id, kind, t, set]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!document || !access.ready) return <p className="text-sm text-zinc-400">{t("loading")}</p>;
  if (!access.canSeeRecord({ module: sale ? "sales-return" : "purchase-return", warehouseId: document.warehouseId, createdById: document.createdById })) {
    return <NotAuthorized />;
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-zinc-400">{sale ? t("saleReturnLower") : t("purchaseReturnLower")}</p>
            <h1 className="text-xl font-semibold text-zinc-800">{document.reference}</h1>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Link href={`${listHref}/${document.id}/edit`} className="rounded-md border border-[#e6e6e6] px-3 py-2 text-center text-sm text-zinc-600 sm:py-1.5">
              {t("edit")}
            </Link>
            <Link href={listHref} className="rounded-md border border-[#b7ebc9] bg-[#f3fbf6] px-3 py-2 text-center text-sm font-medium text-[#3dbe74] sm:py-1.5">
              {t("back")}
            </Link>
          </div>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label={t("date")} value={document.createdAt.slice(0, 10)} />
          <Item label={sale ? t("saleReference") : t("purchaseReference")} value={document.sourceReference} />
          <Item label={sale ? t("customer") : t("supplier")} value={document.partyName} />
          <Item label={t("warehouse")} value={document.warehouseName} />
          <Item label={t("payment")} value={<StatusPill status={document.paymentStatus} />} />
          <Item label={t("total")} value={money(document.grandTotal)} />
          <Item label={t("paid")} value={money(document.paidAmount)} />
          <Item label={t("due")} value={money(document.due)} />
        </dl>
      </section>
      <DataTable
        title={t("returnedItems")}
        rows={document.lines}
        getRowId={(line) => line.key}
        searchText={(line) => `${line.productName} ${line.productCode}`}
        columns={[
          { id: "code", header: t("code"), cell: (line) => line.productCode },
          { id: "name", header: t("product"), cell: (line) => line.productName },
          { id: "qty", header: t("quantity"), cell: (line) => line.qty.toFixed(2) },
          { id: "price", header: t("price"), cell: (line) => money(line.unitPrice) },
          { id: "total", header: t("lineAmount"), cell: (line) => money(line.lineTotal) },
        ]}
      />
    </div>
  );
}

function Item({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-400">{label}</dt>
      <dd className="mt-1 text-zinc-800">{value}</dd>
    </div>
  );
}