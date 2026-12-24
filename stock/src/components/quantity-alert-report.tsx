"use client";

import { useMemo, useState } from "react";
import { DataTable, FileIcon, ToolbarButton } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { Product, Warehouse } from "@/lib/api";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";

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
  warehouses,
  loading,
}: {
  products: Product[];
  warehouses: Warehouse[];
  loading: boolean;
}) {
  const { t } = useAppearance();
  const [warehouseId, setWarehouseId] = useState("");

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
      <FilterSelect
        label={t("warehouse")}
        value={warehouseId}
        onValueChange={setWarehouseId}
        emptyLabel={t("allWarehouses")}
        placeholder={t("allWarehouses")}
        className="mx-auto w-full max-w-sm"
        options={warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name }))}
      />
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
          <>
            <ToolbarButton tone="green" onClick={() => printTable(t("productQuantityAlerts"), headers, exportRows(visible))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("product-quantity-alerts.xls", headers, exportRows(visible))}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </div>
  );
}
