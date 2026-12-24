import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, G, Text as SvgText } from "react-native-svg";
import { DashboardPoint } from "@/lib/api";
import { money, shortDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

const salesColor = "#7c5cfc";
const purchaseColor = "#3b82f6";
const receivedColor = "#22a35a";
const sentColor = "#ef5350";

function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const scaled = value / power;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * power;
}

export function BarChart({
  series,
  leftKey,
  rightKey,
  leftLabel,
  rightLabel,
  leftColor,
  rightColor,
}: {
  series: DashboardPoint[];
  leftKey: "sales" | "received";
  rightKey: "purchases" | "sent";
  leftLabel: string;
  rightLabel: string;
  leftColor: string;
  rightColor: string;
}) {
  const [leftOn, setLeftOn] = useState(true);
  const [rightOn, setRightOn] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(0, ...series.map((day) => Math.max(leftOn ? day[leftKey] : 0, rightOn ? day[rightKey] : 0)));
  const chartMax = niceMax(peak);
  if (!series.length) return <Text className="py-8 text-center text-sm text-muted">{tr("Nothing in this period.")}</Text>;
  const day = hover === null ? null : series[hover];
  return (
    <View>
      <View className="mb-3 flex-row flex-wrap gap-2">
        <Toggle label={leftLabel} color={leftColor} pressed={leftOn} onPress={() => setLeftOn((value) => !value)} />
        <Toggle label={rightLabel} color={rightColor} pressed={rightOn} onPress={() => setRightOn((value) => !value)} />
      </View>
      <Text className="mb-2 min-h-5 text-xs text-muted">
        {day ? `${day.date.slice(5)}  ${leftOn ? `${leftLabel} ${money(day[leftKey])}` : ""}  ${rightOn ? `${rightLabel} ${money(day[rightKey])}` : ""}` : tr("Tap a day")}
      </Text>
      <View className="h-40 flex-row items-end gap-1">
        {series.map((point, index) => (
          <Pressable key={point.date} onPress={() => setHover(index)} className="h-full flex-1 items-center justify-end">
            <View className="w-full flex-1 flex-row items-end justify-center gap-0.5">
              {leftOn ? <Bar color={leftColor} height={(point[leftKey] / chartMax) * 100} /> : null}
              {rightOn ? <Bar color={rightColor} height={(point[rightKey] / chartMax) * 100} /> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function SalesPurchasesChart({ series }: { series: DashboardPoint[] }) {
  return (
    <BarChart
      series={series}
      leftKey="sales"
      rightKey="purchases"
      leftLabel={tr("Sales")}
      rightLabel={tr("Purchases")}
      leftColor={salesColor}
      rightColor={purchaseColor}
    />
  );
}

export function PaymentChart({ series }: { series: DashboardPoint[] }) {
  return (
    <BarChart
      series={series}
      leftKey="received"
      rightKey="sent"
      leftLabel={tr("Received")}
      rightLabel={tr("Sent")}
      leftColor={receivedColor}
      rightColor={sentColor}
    />
  );
}

export function CashBars({ series }: { series: DashboardPoint[] }) {
  const peak = niceMax(Math.max(0, ...series.flatMap((point) => [point.received, point.sent])));
  const compact = series.length > 10;
  if (!series.length) return <Text className="py-8 text-center text-sm text-muted">{tr("Nothing in this period.")}</Text>;
  return (
    <View>
      <View className="h-40 flex-row items-end gap-1">
        {series.map((point) => (
          <View key={point.date} className="h-full flex-1 items-center justify-end">
            <View className="w-full flex-1 flex-row items-end justify-center gap-0.5">
              <CashBar color="#22a35a" height={(point.received / peak) * 100} />
              <CashBar color="#ef5350" height={(point.sent / peak) * 100} />
            </View>
            <Text className="mt-1 text-center text-[9px] text-muted" numberOfLines={1}>
              {compact ? point.date.slice(8) : shortDay(point.date)}
            </Text>
          </View>
        ))}
      </View>
      <View className="mt-3 flex-row justify-center gap-4">
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-2 rounded-full bg-good" />
          <Text className="text-xs text-muted">{tr("Payment Received")}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-2 rounded-full bg-bad" />
          <Text className="text-xs text-muted">{tr("Payment Sent")}</Text>
        </View>
      </View>
    </View>
  );
}

function CashBar({ color, height }: { color: string; height: number }) {
  const size = height > 0 ? Math.max(height, 4) : 0;
  return <View style={{ height: `${size}%`, backgroundColor: color, width: 7, borderRadius: 4 }} />;
}

function Bar({ color, height }: { color: string; height: number }) {
  const size = height > 0 ? Math.max(height, 3) : 0;
  return <View style={{ height: `${size}%`, backgroundColor: color, width: 8, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />;
}

function Toggle({ label, color, pressed, onPress }: { label: string; color: string; pressed: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={`flex-row items-center gap-2 rounded-full px-3 py-1 ${pressed ? "bg-card" : ""}`}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: pressed ? color : "#d4d4d8" }} />
      <Text className={`text-xs font-medium ${pressed ? "text-ink" : "text-muted"}`}>{label}</Text>
    </Pressable>
  );
}

const shareColors = ["#7c5cfc", "#3b82f6", "#22a35a", "#e39b2b", "#ef5350"];

export function SharePie({ items }: { items: { id?: string; name: string; amount: number }[] }) {
  const colors = useTheme((state) => state.colors);
  const [active, setActive] = useState<string | null>(null);
  const ranked = items.filter((item) => item.amount > 0).slice(0, 5);
  const total = ranked.reduce((sum, item) => sum + item.amount, 0);
  if (!ranked.length || total <= 0) return <Text className="py-8 text-center text-sm text-muted">{tr("Nothing to chart in this period.")}</Text>;
  const radius = 58;
  const ring = 2 * Math.PI * radius;
  let cursor = 0;
  const slices = ranked.map((item, index) => {
    const start = cursor;
    cursor += item.amount / total;
    const end = index === ranked.length - 1 ? 1 : cursor;
    const key = item.id ?? item.name;
    return { ...item, key, start, end, color: shareColors[index % shareColors.length] };
  });
  const selected = slices.find((item) => item.key === active) ?? null;
  return (
    <View className="items-center">
      <Svg width={208} height={208} viewBox="0 0 200 200">
        <G rotation={-90} originX={100} originY={100}>
          <Circle cx={100} cy={100} r={radius} stroke={colors.line} strokeWidth={22} fill="none" />
          {slices.map((item) => {
            const length = Math.max((item.end - item.start) * ring - (slices.length > 1 ? 3 : 0), 1);
            return (
              <Circle
                key={item.key}
                cx={100}
                cy={100}
                r={radius}
                stroke={item.color}
                strokeWidth={selected?.key === item.key ? 30 : 22}
                fill="none"
                strokeDasharray={`${length} ${ring - length}`}
                strokeDashoffset={-item.start * ring}
                onPress={() => setActive((current) => (current === item.key ? null : item.key))}
              />
            );
          })}
        </G>
        <SvgText x={100} y={96} textAnchor="middle" fill={colors.ink} fontSize={12} fontWeight="600">
          {money(selected?.amount ?? total)}
        </SvgText>
        <SvgText x={100} y={114} textAnchor="middle" fill={colors.muted} fontSize={11}>
          {selected ? selected.name.slice(0, 14) : tr("Total")}
        </SvgText>
      </Svg>
      <View className="mt-1 w-full gap-1">
        {slices.map((item) => {
          const percent = Math.round((item.amount / total) * 100);
          const chosen = selected?.key === item.key;
          return (
            <Pressable key={item.key} onPress={() => setActive((current) => (current === item.key ? null : item.key))} className="flex-row items-center justify-between py-1">
              <View className="flex-1 flex-row items-center gap-2">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.color }} />
                <Text className={`flex-1 text-sm ${chosen ? "font-semibold text-ink" : "text-ink"}`} numberOfLines={1}>
                  {item.name}
                </Text>
              </View>
              <Text className="text-sm font-semibold text-ink">
                {percent}% · {money(item.amount)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
