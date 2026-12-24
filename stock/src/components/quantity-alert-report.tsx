"use client";

import { useMemo } from "react";
import { DataTable } from "@/components/data-table";
import { ReportExports, ReportFilterBar } from "@/components/report-filters";
import type { Product } from "@/lib/api";
import { useAppearance } from "@/lib/appearance";
import { useReportFilters } from "@/lib/report-range";

type AlertRow = {
  id: string;
  product: string;
  code: string;
  warehouse: string;
  quantity: number;
  alert: number;
};

export function QuantityAlertReport({
  products,
  loading,
}: {
  products: Product[];
  loading: boolean;
}) {
  const { t } = useAppearance();
  const { warehouseId } = useReportFilters();

  const rows = useMemo(() => {
    const alerts: AlertRow[] = [];
    for (const product of products) {
      const stocks = product.stocks.filter((stock) => stock.tracked && stock.stockAlert != null && (!warehouseId || stock.warehouseId === warehouseId));
      if (stocks.length || product.stocks.some((stock) => stock.stockAlert != null)) {
        for (const stock of stocks) {
          if (stock.qty > (stock.stockAlert ?? 0)) continue;
          alerts.push({
            id: `${product.id}-${stock.warehouseId}`,
            product: product.name,
            code: product.code,
            warehouse: stock.warehouseName,
            quantity: stock.qty,
            alert: stock.stockAlert ?? 0,
          });
        }
        continue;
      }
      if (product.stockAlert == null) continue;
      const fallback = product.stocks.filter((stock) => stock.tracked && (!warehouseId || stock.warehouseId === warehouseId));
      for (const stock of fallback) {
        if (stock.qty > product.stockAlert) continue;
        alerts.push({
          id: `${product.id}-${stock.warehouseId}`,
          product: product.name,
          code: product.code,
          warehouse: stock.warehouseName,
          quantity: stock.qty,
          alert: product.stockAlert,
        });
      }
    }
    return alerts.sort((left, right) => left.quantity - right.quantity || left.product.localeCompare(right.product));
  }, [products, warehouseId]);

  const headers = [t("product"), t("code"), t("warehouse"), t("quantity"), t("alert")];

  function exportRows(items: AlertRow[]) {
    return items.map((row) => [row.product, row.code, row.warehouse, row.quantity.toFixed(2), row.alert.toFixed(2)]);
  }

  return (
    <div className="space-y-3">
      <ReportFilterBar dates={false} />
      <DataTable
        title={t("productQuantityAlerts")}
        rows={loading ? [] : rows}
        minWidth={720}
        getRowId={(row) => row.id}
        searchText={(row) => [row.product, row.code, row.warehouse, row.quantity.toFixed(2), row.alert.toFixed(2)].join(" ")}
        searchPlaceholder={t("searchQuantityAlerts")}
        empty={loading ? t("loading") : t("noProductsAtAlertQuantity")}
        columns={[
          { id: "product", header: t("product"), sortable: true, sortValue: (row) => row.product, cell: (row) => row.product },
          { id: "code", header: t("code"), sortable: true, sortValue: (row) => row.code, cell: (row) => row.code },
          { id: "warehouse", header: t("warehouse"), sortable: true, sortValue: (row) => row.warehouse, cell: (row) => row.warehouse },
          {
            id: "quantity",
            header: t("quantity"),
            sortable: true,
            sortValue: (row) => row.quantity,
            cell: (row) => <span className="font-medium text-rose-500">{row.quantity.toFixed(2)}</span>,
          },
          { id: "alert", header: t("alert"), sortable: true, sortValue: (row) => row.alert, cell: (row) => row.alert.toFixed(2) },
        ]}
        toolbar={(visible) => (
          <ReportExports title={t("productQuantityAlerts")} headers={headers} rows={() => exportRows(visible)} dates={false} />
        )}
      />
    </div>
  );
}
