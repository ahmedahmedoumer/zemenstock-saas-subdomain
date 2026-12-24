import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { Button, Notice } from "@/components/ui";
import { tr, trMessage } from "@/lib/i18n-text";
import { importCsv, pickCsv, type ImportResult } from "@/lib/import-csv";
import { type ImportColumn } from "@/lib/samples";
import { downloadSample } from "@/lib/table-file";

export const pageSize = 10;

export function usePage<T>(rows: T[], resetKey: string) {
  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
  }, [resetKey]);
  const count = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, count - 1);
  return {
    page: current,
    total: rows.length,
    visible: rows.slice(current * pageSize, current * pageSize + pageSize),
    setPage,
  };
}

export function useInfinitePage<T>(rows: T[], resetKey: string) {
  const [count, setCount] = useState(pageSize);
  useEffect(() => {
    setCount(pageSize);
  }, [resetKey]);
  const visibleCount = Math.min(rows.length, Math.max(pageSize, count));
  return {
    visible: rows.slice(0, visibleCount),
    hasMore: visibleCount < rows.length,
    loadMore: () => setCount((current) => Math.min(rows.length, current + pageSize)),
  };
}

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const count = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  return (
    <View className="flex-row items-center justify-between border-t border-line bg-card px-4 py-2" style={{ paddingBottom: 16, marginBottom: 10 }}>
      <Pressable disabled={page <= 0} onPress={() => onPage(page - 1)} className="rounded-xl px-2 py-2">
        <Text className={`text-sm font-semibold ${page <= 0 ? "text-line" : "text-brand"}`}>{tr("Previous")}</Text>
      </Pressable>
      <Text className="text-sm text-muted">
        {tr("{from}–{to} of {total}", { from, to, total })}
      </Text>
      <Pressable disabled={page >= count - 1} onPress={() => onPage(page + 1)} className="rounded-xl px-2 py-2">
        <Text className={`text-sm font-semibold ${page >= count - 1 ? "text-line" : "text-brand"}`}>{tr("Next")}</Text>
      </Pressable>
    </View>
  );
}

export function ImportSheet({
  visible,
  title,
  columns,
  sampleName,
  sampleCsv,
  path,
  onClose,
  onImported,
}: {
  visible: boolean;
  title: string;
  columns: ImportColumn[];
  sampleName: string;
  sampleCsv: string;
  path: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [savingSample, setSavingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function saveSample() {
    setError(null);
    setSaved(null);
    setSavingSample(true);
    try {
      setSaved(await downloadSample(sampleName, sampleCsv));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the sample.");
    } finally {
      setSavingSample(false);
    }
  }

  async function choose() {
    setError(null);
    try {
      const file = await pickCsv();
      if (!file) return;
      setPending(true);
      const imported = await importCsv(path, file);
      setResult(imported);
      onImported();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import the file.");
    } finally {
      setPending(false);
    }
  }

  return (
    <FormSheet
      visible={visible}
      title={title}
      onClose={() => {
        setError(null);
        setSaved(null);
        setResult(null);
        onClose();
      }}
    >
      <Text className="text-sm text-muted">{tr("Use these columns in the sample file, fill in your rows, then choose that CSV.")}</Text>
      <View className="overflow-hidden rounded-xl border border-line">
        {columns.map((column, index) => (
          <View key={column.name} className={`flex-row ${index < columns.length - 1 ? "border-b border-line" : ""}`}>
            <Text className="w-[34%] border-r border-line px-2 py-2.5 text-sm text-ink">{column.name}</Text>
            <View className="flex-1 gap-1 px-2 py-2.5">
              <Text className={`self-start rounded border px-2 py-0.5 text-xs ${column.required ? "border-good text-good" : "border-brand text-brand"}`}>
                {column.required ? tr("This Field is required") : tr("Field optional")}
              </Text>
              {column.hint ? <Text className="text-xs font-semibold text-ink">{tr(column.hint)}</Text> : null}
            </View>
          </View>
        ))}
      </View>
      <Button
        label={savingSample ? tr("Saving...") : tr("Download sample")}
        tone="plain"
        disabled={savingSample}
        onPress={() => void saveSample()}
      />
      {saved ? <Text className="text-sm text-ink">{saved}</Text> : null}
      <Button label={pending ? tr("Importing...") : tr("Choose CSV")} disabled={pending} onPress={() => void choose()} />
      {result ? <Text className="text-sm text-ink">{importMessage(result)}</Text> : null}
      {error ? <Notice text={error} /> : null}
    </FormSheet>
  );
}

function importMessage(result: ImportResult) {
  const created = result.created === 1 ? tr("Imported 1 row.") : tr("Imported {count} rows.", { count: result.created });
  return [created, ...result.errors.slice(0, 3).map(trMessage)].join(" ");
}
