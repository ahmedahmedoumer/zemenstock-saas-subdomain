import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { PressableScale } from "@/components/motion";
import { Pill, shadow } from "@/components/ui";
import { confirmationLabel } from "@/components/sync-banner";
import { Trade } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";

export type RowAction = { label: string; onPress: () => void; danger?: boolean };

export function filterTrades(trades: Trade[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return trades;
  return trades.filter((trade) => `${trade.reference} ${trade.partyName}`.toLowerCase().includes(needle));
}

export function TradeRow({
  trade,
  onPress,
  onPay,
  actions = [],
}: {
  trade: Trade;
  onPress: () => void;
  onPay?: () => void;
  actions?: RowAction[];
}) {
  const [menu, setMenu] = useState(false);
  const unpaid = trade.paymentStatus !== "paid" && trade.due > 0.001;
  const status = trade.fulfillmentStatus ? trade.fulfillmentStatus.replaceAll("_", " ") : "";
  return (
    <View style={{ marginBottom: 12 }}>
      <PressableScale onPress={onPress} scaleTo={0.98} contentStyle={shadow} className="rounded-2xl bg-card px-4 py-3.5">
        <View className="flex-row items-start">
          <View className="min-w-0 flex-1 pr-2">
            <Text className="text-base font-bold text-ink" numberOfLines={1}>
              {trade.reference}
            </Text>
            <Text className="text-sm text-muted" numberOfLines={1}>
              {trade.partyName}
            </Text>
          </View>
          <Text className="text-base font-bold text-ink">{money(trade.grandTotal)}</Text>
          {actions.length ? (
            <Pressable
              accessibilityLabel={tr("Actions")}
              onPress={() => setMenu(true)}
              hitSlop={8}
              className="ml-1 h-8 w-8 items-center justify-center"
            >
              <Text className="text-xl font-bold leading-5 text-muted">⋮</Text>
            </Pressable>
          ) : null}
        </View>
        <Text className="mt-1 text-sm text-muted" numberOfLines={1}>
          {trade.warehouseName} · {prettyDay(trade.date)}
        </Text>
        {trade.syncStatus || trade.confirmation ? (
          <Text className="mt-1 text-xs text-muted">{confirmationLabel(trade.syncStatus, trade.confirmation)}</Text>
        ) : null}
        <View className="mt-2 flex-row flex-wrap items-center gap-2">
          {trade.returned ? (
            <View className="rounded-full bg-[#fde8e8] px-2 py-0.5">
              <Text className="text-[11px] font-semibold uppercase text-bad">{tr("Returned")}</Text>
            </View>
          ) : null}
          {status ? (
            <View className="rounded-full bg-[#e7f6ee] px-2 py-0.5">
              <Text className="text-[11px] font-semibold capitalize text-good">{tr(status)}</Text>
            </View>
          ) : null}
          <Pill status={trade.paymentStatus} />
        </View>
        <Text className="mt-2 text-sm text-muted">{tr("Paid {paidAmount} · Due {due}", { paidAmount: money(trade.paidAmount), due: money(trade.due) })}
        </Text>
        {onPay && unpaid ? <PayButton due={trade.due} onPress={onPay} /> : null}
      </PressableScale>
      <Modal visible={menu} transparent animationType="slide" onRequestClose={() => setMenu(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <Pressable style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} onPress={() => setMenu(false)} />
          <View className="rounded-t-3xl bg-card px-4 pb-8 pt-3">
            <Text className="mb-2 text-base font-bold text-ink">{trade.reference}</Text>
            {actions.map((action) => (
              <Pressable
                key={action.label}
                onPress={() => {
                  setMenu(false);
                  action.onPress();
                }}
                className="border-b border-line py-3.5"
              >
                <Text className={`text-base ${action.danger ? "font-semibold text-bad" : "text-ink"}`}>{action.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setMenu(false)} className="mt-2 items-center rounded-xl bg-canvas py-3">
              <Text className="text-base font-semibold text-ink">{tr("Close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function PayButton({ due, onPress }: { due: number; onPress: () => void }) {
  return (
    <View className="mt-3 flex-row items-center justify-between border-t border-line pt-3">
      <Text className="text-sm text-muted">{tr("Due")}{" "}<Text className="font-bold text-bad">{money(due)}</Text>
      </Text>
      <Pressable
        accessibilityLabel={tr("Add payment")}
        onPress={onPress}
        hitSlop={6}
        className="flex-row items-center gap-1.5 rounded-full bg-brand px-3.5 py-2 active:opacity-80"
      >
        <SymbolView name={{ ios: "plus.circle.fill", android: "payments", web: "payments" }} tintColor="#ffffff" size={16} />
        <Text className="text-[13px] font-bold text-white">{tr("Add payment")}</Text>
      </Pressable>
    </View>
  );
}
