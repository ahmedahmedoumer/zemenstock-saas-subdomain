import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { PayButton } from "@/components/trade-row";
import { Pill, shadow } from "@/components/ui";
import { confirmationLabel } from "@/components/sync-banner";
import { Trade } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";

export function TradeDetailView({
  trade,
  kind = "sale",
  onPay,
}: {
  trade: Trade;
  kind?: "sale" | "purchase";
  onPay?: () => void;
}) {
  const router = useRouter();
  const returnPath =
    kind === "sale"
      ? `/(tabs)/more/records/sale-returns/new?source=${encodeURIComponent(trade.id)}`
      : `/(tabs)/more/records/purchase-returns/new?source=${encodeURIComponent(trade.id)}`;

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
      <View style={shadow} className="rounded-2xl bg-card p-4">
        <Text className="text-xl font-bold text-ink">{trade.reference}</Text>
        {trade.returned ? (
          <View className="mt-2 self-start rounded-full bg-[#fde8e8] px-2 py-0.5">
            <Text className="text-[11px] font-semibold uppercase text-bad">{tr("Returned")}</Text>
          </View>
        ) : null}
        <Text className="mt-1 text-sm text-muted">
          {trade.partyName} · {trade.warehouseName} · {prettyDay(trade.date)}
        </Text>
        <Pill status={trade.paymentStatus} />
        {trade.syncStatus || trade.confirmation ? (
          <Text className="mt-2 text-xs text-muted">{confirmationLabel(trade.syncStatus, trade.confirmation)}</Text>
        ) : null}
        <Pressable
          onPress={() => router.push(returnPath as never)}
          className="mt-3 self-start rounded-full bg-brand px-3.5 py-2 active:opacity-80"
        >
          <Text className="text-[13px] font-bold text-white">{kind === "sale" ? tr("Sale return") : tr("Purchase return")}</Text>
        </Pressable>
      </View>
      {trade.lines.map((line, index) => (
        <View key={`${line.productId}-${index}`} style={shadow} className="flex-row items-center justify-between rounded-2xl bg-card px-4 py-3">
          <View className="flex-1 pr-3">
            <Text className="text-base font-semibold text-ink">{line.productName}</Text>
            <Text className="text-sm text-muted">
              {line.qty} {line.unit || ""} × {money(line.unitPrice)}
              {line.tax ? ` · ${tr(line.taxType === "inclusive" ? "Tax {tax} included" : "Tax {tax} added", { tax: money(line.tax) })}` : ""}
            </Text>
          </View>
          <Text className="font-semibold text-ink">{money(line.lineTotal ?? line.qty * line.unitPrice - line.discount)}</Text>
        </View>
      ))}
      <View style={shadow} className="rounded-2xl bg-card p-4">
        <Amount label={tr("Total")} value={money(trade.grandTotal)} />
        <Amount label={tr("Paid")} value={money(trade.paidAmount)} />
        <Amount label={tr("Due")} value={money(trade.due)} />
        {onPay && trade.paymentStatus !== "paid" && trade.due > 0.001 ? <PayButton due={trade.due} onPress={onPay} /> : null}
      </View>
    </ScrollView>
  );
}

function Amount({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between py-1">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="text-base font-semibold text-ink">{value}</Text>
    </View>
  );
}
