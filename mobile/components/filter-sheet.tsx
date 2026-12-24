import { ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Button } from "@/components/ui";
import { tr } from "@/lib/i18n-text";

export function FilterSheet({
  visible,
  title,
  onClose,
  onApply,
  onReset,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onApply: () => void;
  onReset: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/40">
        <Pressable style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} onPress={onClose} />
        <View className="max-h-[80%] w-full max-w-[640px] self-center rounded-t-3xl bg-canvas px-4 pb-8 pt-4">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-ink">{title}</Text>
            <Pressable onPress={onClose}>
              <Text className="text-base font-semibold text-brand">{tr("Close")}</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3">
            {children}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button label={tr("Filter")} onPress={onApply} />
              </View>
              <View className="flex-1">
                <Button label={tr("Reset")} tone="plain" onPress={onReset} />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ListActions({
  onFilter,
  onExport,
  onExcel,
  onImport,
  filtered,
}: {
  onFilter?: () => void;
  onExport: () => void;
  onExcel?: () => void;
  onImport?: () => void;
  filtered?: boolean;
}) {
  return (
    <View className="flex-row gap-2">
      {onFilter ? (
        <Pressable onPress={onFilter} className="min-w-0 flex-1 items-center rounded-xl bg-card px-1 py-3">
          <Text className="text-sm font-semibold text-brand" numberOfLines={1}>
            {filtered ? tr("Filter · on") : tr("Filter")}
          </Text>
        </Pressable>
      ) : null}
      <Pressable onPress={onExport} className="min-w-0 flex-1 items-center rounded-xl bg-card px-1 py-3">
        <Text className="text-sm font-semibold text-good" numberOfLines={1}>{tr("PDF")}</Text>
      </Pressable>
      {onExcel ? (
        <Pressable onPress={onExcel} className="min-w-0 flex-1 items-center rounded-xl bg-card px-1 py-3">
          <Text className="text-sm font-semibold text-bad" numberOfLines={1}>{tr("Excel")}</Text>
        </Pressable>
      ) : null}
      {onImport ? (
        <Pressable onPress={onImport} className="min-w-0 flex-1 items-center rounded-xl bg-card px-1 py-3">
          <Text className="text-sm font-semibold text-ink" numberOfLines={1}>{tr("Import")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
