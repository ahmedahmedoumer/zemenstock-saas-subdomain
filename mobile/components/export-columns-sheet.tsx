import { ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Button } from "@/components/ui";
import { tr, trMessage } from "@/lib/i18n-text";

export type ExportColumn = { id: string; label: string };

export function ExportColumnsSheet({
  visible,
  title,
  columns,
  selected,
  error,
  onClose,
  onToggle,
  onSelectAll,
  onPdf,
  onExcel,
  children,
}: {
  visible: boolean;
  title: string;
  columns: ExportColumn[];
  selected: string[];
  error?: string | null;
  onClose: () => void;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onPdf: () => void;
  onExcel: () => void;
  children?: ReactNode;
}) {
  const allSelected = columns.length > 0 && columns.every((column) => selected.includes(column.id));
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/40">
        <Pressable style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} onPress={onClose} />
        <View className="max-h-[80%] rounded-t-3xl bg-canvas px-4 pb-8 pt-4">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-ink">{title}</Text>
            <Pressable onPress={onClose}>
              <Text className="text-base font-semibold text-brand">{tr("Close")}</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3">
            {children}
            <View className="flex-row items-center justify-between">
              <Text className="text-sm text-muted">{tr("Choose columns")}</Text>
              <Pressable onPress={onSelectAll}>
                <Text className="text-sm font-semibold text-brand">{allSelected ? tr("Clear") : tr("Select all")}</Text>
              </Pressable>
            </View>
            {columns.map((column) => (
              <Pressable key={column.id} onPress={() => onToggle(column.id)} className="flex-row items-center gap-3 rounded-xl bg-card px-3 py-3">
                <View className={`h-5 w-5 items-center justify-center rounded border ${selected.includes(column.id) ? "border-brand bg-brand" : "border-zinc-300"}`}>
                  {selected.includes(column.id) ? <Text className="text-xs font-semibold text-white">✓</Text> : null}
                </View>
                <Text className="text-sm text-ink">{column.label}</Text>
              </Pressable>
            ))}
            {error ? <Text className="text-sm text-bad">{trMessage(error)}</Text> : null}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button label={tr("PDF")} onPress={onPdf} />
              </View>
              <View className="flex-1">
                <Button label={tr("Excel")} tone="plain" onPress={onExcel} />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
