import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { ExportColumnsSheet } from "@/components/export-columns-sheet";
import { ListActions } from "@/components/filter-sheet";
import { withRecordModule } from "@/components/module-gate";
import { MoreBackButton } from "@/components/more-back";
import { Loading, Message, shadow } from "@/components/ui";
import { getBanks, getLedger } from "@/lib/api";
import {
  accountExportColumns,
  accountExportHeaders,
  accountExportRows,
  defaultAccountExportColumns,
  transactionsForAccount,
  type AccountExportColumn,
} from "@/lib/account-export";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { exportCsv, exportPdf } from "@/lib/table-file";

function AccountDetailScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string }>();
  const navigation = useNavigation();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const banks = useQuery({ queryKey: ["banks"], queryFn: getBanks });
  const ledger = useQuery({ queryKey: ["ledger"], queryFn: () => getLedger() });
  const bank = (banks.data ?? []).find((item) => item.id === id);
  const rows = transactionsForAccount(ledger.data ?? [], banks.data ?? [], id ?? "");
  const [exportOpen, setExportOpen] = useState(false);
  const [selected, setSelected] = useState<AccountExportColumn[]>([...defaultAccountExportColumns]);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({
      title: bank?.name ?? tr("Account"),
      headerLeft: () => <MoreBackButton />,
    });
  }, [bank?.name, navigation]);

  if (banks.isPending || ledger.isPending) return <Loading />;
  if (banks.isError) return <Message title={tr("Could not load this account")} detail={banks.error.message} />;
  if (!bank) return <Message title={tr("Account not found")} detail={tr("This account is not on the list.")} />;

  function toggleColumn(column: string) {
    setSelected((current) =>
      current.includes(column as AccountExportColumn)
        ? current.filter((item) => item !== column)
        : [...current, column as AccountExportColumn],
    );
    setExportError(null);
  }

  function exportPayload() {
    const chosen = accountExportColumns.map((column) => column.id).filter((column) => selected.includes(column));
    if (!chosen.length) {
      setExportError("Choose at least one column");
      return null;
    }
    if (!rows.length) {
      setExportError("No transactions to export.");
      return null;
    }
    return {
      title: tr("{name} transactions", { name: bank?.name ?? tr("Account") }),
      headers: accountExportHeaders(chosen),
      rows: accountExportRows(rows, banks.data ?? [], chosen),
    };
  }

  return (
    <View className="flex-1 bg-canvas">
      <FlatList
        className="flex-1"
        contentContainerClassName="gap-3 p-4 pb-10"
        data={rows}
        keyExtractor={(row) => row.id}
        ListHeaderComponent={
          <View className="gap-3">
            <View style={shadow} className="rounded-2xl bg-card px-4 py-3">
              <Text className="text-lg font-semibold text-ink">{bank.name}</Text>
              <Text className="text-sm text-muted">
                {bank.kind === "cash" ? tr("Cash") : tr("Bank")} · {bank.accountNumber || tr("No number")}
              </Text>
              <Text className={`mt-2 text-base font-semibold ${bank.balance < 0 ? "text-bad" : "text-ink"}`}>{money(bank.balance)}</Text>
            </View>
            <ListActions
              onExport={() => {
                setExportError(null);
                setExportOpen(true);
              }}
              onExcel={() => {
                setExportError(null);
                setExportOpen(true);
              }}
            />
            {rows.length === 0 ? <Text className="text-sm text-muted">{tr("No payments have been posted to this account yet.")}</Text> : null}
          </View>
        }
        renderItem={({ item: row }) => (
          <View style={shadow} className="rounded-2xl bg-card px-4 py-3">
            <Text className="text-base font-semibold text-ink">{row.reference}</Text>
            <Text className="text-sm text-muted">
              {label(row.source)} · {row.partyName} · {row.method === "bank" ? tr("Transfer") : tr("Cash")} · {row.direction === "in" ? tr("In") : tr("Out")} · {money(row.amount)}
            </Text>
            <Text className="text-sm text-muted">{prettyDay(row.createdAt)}</Text>
          </View>
        )}
      />
      <ExportColumnsSheet
        visible={exportOpen}
        title={tr("Export transactions")}
        columns={[...accountExportColumns]}
        selected={selected}
        error={exportError}
        onClose={() => setExportOpen(false)}
        onToggle={toggleColumn}
        onSelectAll={() =>
          setSelected(selected.length === accountExportColumns.length ? [] : accountExportColumns.map((column) => column.id))
        }
        onPdf={() => {
          const payload = exportPayload();
          if (!payload) return;
          void exportPdf(payload.title, payload.headers, payload.rows);
          setExportOpen(false);
        }}
        onExcel={() => {
          const payload = exportPayload();
          if (!payload) return;
          void exportCsv(payload.title, payload.headers, payload.rows);
          setExportOpen(false);
        }}
      />
    </View>
  );
}

function label(source: string) {
  if (source === "sale") return tr("Sale");
  if (source === "purchase") return tr("Purchase");
  if (source === "expense") return tr("Expense");
  if (source === "sale-return") return tr("Sale return");
  if (source === "purchase-return") return tr("Purchase return");
  return source;
}

export default withRecordModule(AccountDetailScreen);
