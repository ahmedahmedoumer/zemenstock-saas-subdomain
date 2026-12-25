"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { DataTable } from "@/components/data-table";
import { fieldClass } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import { useT } from "@/lib/appearance";
import { readCurrencies, saveCurrencies, type Currency } from "@/lib/preferences";

const useCurrencies = create<{ rows: Currency[]; code: string; name: string; symbol: string }>()(() => ({ rows: [], code: "", name: "", symbol: "" }));

function persist(rows: Currency[]) {
  useCurrencies.setState({ rows });
  saveCurrencies(rows);
}

export function CurrencyTab() {
  const access = useAccess();
  const t = useT();
  const { rows, code, name, symbol } = useCurrencies();

  useEffect(() => useCurrencies.setState({ rows: readCurrencies(), code: "", name: "", symbol: "" }), []);

  return (
    <div className="space-y-4">
      <form
        className="panel grid gap-3 sm:grid-cols-[repeat(3,minmax(0,18rem))_auto] sm:justify-start"
        onSubmit={(event) => {
          event.preventDefault();
          if (!code.trim() || !name.trim() || !symbol.trim()) return;
          persist([
            ...rows,
            { id: code.trim().toLowerCase(), code: code.trim().toUpperCase(), name: name.trim(), symbol: symbol.trim(), isDefault: rows.length === 0 },
          ]);
          useCurrencies.setState({ code: "", name: "", symbol: "" });
        }}
      >
        <input value={code} onChange={(event) => useCurrencies.setState({ code: event.target.value })} placeholder={t("code")} className={fieldClass} />
        <input value={name} onChange={(event) => useCurrencies.setState({ name: event.target.value })} placeholder={t("name")} className={fieldClass} />
        <input value={symbol} onChange={(event) => useCurrencies.setState({ symbol: event.target.value })} placeholder={t("symbol")} className={fieldClass} />
        {access.can("currency", "create") ? (
          <button type="submit" className="rounded-md h-10 bg-[var(--theme)] px-5 text-sm text-white">
            {t("addCurrency")}
          </button>
        ) : null}
      </form>
      <DataTable
        rows={rows}
        minWidth={480}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.code} ${row.name} ${row.symbol}`}
        empty={t("noCurrenciesYet")}
        columns={[
          { id: "code", header: t("code"), cell: (row) => row.code },
          { id: "name", header: t("name"), cell: (row) => row.name },
          { id: "symbol", header: t("symbol"), cell: (row) => row.symbol },
          {
            id: "default",
            header: t("default"),
            cell: (row) => (
              <button
                type="button"
                disabled={!access.can("currency", "edit")}
                className={row.isDefault ? "text-sm font-medium text-[var(--theme)]" : "text-sm text-[#3b82f6] disabled:text-zinc-400"}
                onClick={() => persist(rows.map((item) => ({ ...item, isDefault: item.id === row.id })))}
              >
                {row.isDefault ? t("default") : t("makeDefault")}
              </button>
            ),
          },
        ]}
      />
    </div>
  );
}
