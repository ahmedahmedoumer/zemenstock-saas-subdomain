"use client";

import { DateRange } from "@/components/date-range";
import { FileIcon, ToolbarButton } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { useWarehouses } from "@/lib/queries";
import { presetRange, rangeProblem, useReportFilters, type RangePreset } from "@/lib/report-range";

const presets: { id: RangePreset; labelKey: string }[] = [
  { id: "today", labelKey: "rangeToday" },
  { id: "week", labelKey: "rangeWeek" },
  { id: "month", labelKey: "rangeMonth" },
  { id: "lastMonth", labelKey: "rangeLastMonth" },
  { id: "year", labelKey: "rangeYear" },
  { id: "all", labelKey: "rangeAll" },
];

/** Start date, end date and warehouse, shown above every report. */
export function ReportFilterBar({ dates = true, warehouse = true }: { dates?: boolean; warehouse?: boolean }) {
  const { t } = useAppearance();
  const access = useAccess();
  const filters = useReportFilters();
  const warehouses = (useWarehouses().data ?? []).filter((row) => access.allowsWarehouse(row.id));
  return (
    <section className="surface space-y-3 p-3 sm:p-4" aria-label={t("filter")}>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] lg:items-end">
        {dates ? (
          <DateRange from={filters.from} to={filters.to} onFrom={(from) => from && filters.set({ from })} onTo={(to) => to && filters.set({ to })} />
        ) : null}
        {warehouse ? (
          <FilterSelect
            label={t("warehouse")}
            value={filters.warehouseId}
            onValueChange={(warehouseId) => filters.set({ warehouseId })}
            emptyLabel={t("allWarehousesOption")}
            placeholder={t("allWarehousesOption")}
            options={warehouses.map((row) => ({ value: row.id, label: row.name }))}
          />
        ) : null}
      </div>
      {dates ? (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const range = presetRange(preset.id);
            const active = range.from === filters.from && range.to === filters.to;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => filters.set(range)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  active
                    ? "border-[var(--theme)] bg-[var(--theme)] text-white"
                    : "border-border text-muted-foreground hover:border-[var(--theme)] hover:text-[var(--theme)]"
                }`}
              >
                {t(preset.labelKey)}
              </button>
            );
          })}
        </div>
      ) : null}
      {dates && rangeProblem(filters) ? <p className="text-sm text-rose-500">{t("dateRangeFromInvalid")}</p> : null}
    </section>
  );
}

/** Adds the days and the warehouse to a report's title, so a saved file says what it covers. */
export function useReportTitle() {
  const { t } = useAppearance();
  const { from, to, warehouseId } = useReportFilters();
  const warehouses = useWarehouses().data ?? [];
  return (title: string, { dates = true }: { dates?: boolean } = {}) =>
    [
      title,
      dates ? t("exportPeriod").replace("{from}", from).replace("{to}", to) : "",
      warehouseId ? (warehouses.find((row) => row.id === warehouseId)?.name ?? "") : "",
    ]
      .filter(Boolean)
      .join(" - ");
}

/** The PDF and Excel buttons of a report. Both files hold every row that matches, not only the page on screen. */
export function ReportExports({ title, headers, rows, dates }: { title: string; headers: string[]; rows: () => string[][]; dates?: boolean }) {
  const { t } = useAppearance();
  const name = useReportTitle()(title, { dates });
  return (
    <>
      <ToolbarButton tone="green" onClick={() => printTable(name, headers, rows())}>
        <FileIcon /> {t("pdf")}
      </ToolbarButton>
      <ToolbarButton tone="red" onClick={() => downloadExcel(`${name}.xls`, headers, rows())}>
        <FileIcon /> {t("excel")}
      </ToolbarButton>
    </>
  );
}
