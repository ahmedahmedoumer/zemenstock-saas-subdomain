import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { day, prettyDay } from "@/lib/format";

const weekdays = ["S", "M", "T", "W", "T", "F", "S"];

function parseIso(value: string) {
  const [year, month, date] = value.split("-").map(Number);
  if (!year || !month || !date) return new Date();
  return new Date(year, month - 1, date);
}

export function DateField({
  label,
  value,
  onChange,
  minimum,
  maximum,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  minimum?: string;
  maximum?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = parseIso(value);
  const [cursor, setCursor] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));

  function openCalendar() {
    const current = parseIso(value);
    setCursor(new Date(current.getFullYear(), current.getMonth(), 1));
    setOpen(true);
  }

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
    const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const days: (number | null)[] = Array.from({ length: first }, () => null);
    for (let date = 1; date <= count; date += 1) days.push(date);
    while (days.length % 7 !== 0) days.push(null);
    return days;
  }, [cursor]);

  const title = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <View className="flex-1 gap-1.5">
      <Text className="text-sm font-medium text-muted">{label}</Text>
      <Pressable onPress={openCalendar} className="flex-row items-center justify-between rounded-xl border border-line bg-card px-3 py-3">
        <Text className="text-base font-semibold text-ink">{prettyDay(value) || "Choose"}</Text>
        <SymbolView name={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }} tintColor="#9aa3b5" size={18} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 items-center justify-center bg-black/40 px-6" onPress={() => setOpen(false)}>
          <Pressable className="w-full rounded-3xl bg-card p-4" onPress={() => undefined}>
            <View className="mb-3 flex-row items-center justify-between">
              <Pressable onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="h-9 w-9 items-center justify-center rounded-full bg-canvas">
                <Text className="text-lg text-ink">‹</Text>
              </Pressable>
              <Text className="text-base font-semibold text-ink">{title}</Text>
              <Pressable onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="h-9 w-9 items-center justify-center rounded-full bg-canvas">
                <Text className="text-lg text-ink">›</Text>
              </Pressable>
            </View>
            <View className="mb-1 flex-row">
              {weekdays.map((name, index) => (
                <Text key={`${name}-${index}`} className="flex-1 text-center text-xs font-semibold text-muted">
                  {name}
                </Text>
              ))}
            </View>
            <View className="flex-row flex-wrap">
              {cells.map((date, index) => {
                if (!date) return <View key={`empty-${index}`} className="h-10 w-[14.28%]" />;
                const iso = day(new Date(cursor.getFullYear(), cursor.getMonth(), date));
                const blocked = (minimum && iso < minimum) || (maximum && iso > maximum);
                const chosen = iso === value;
                return (
                  <Pressable
                    key={iso}
                    disabled={Boolean(blocked)}
                    onPress={() => {
                      onChange(iso);
                      setOpen(false);
                    }}
                    className="h-10 w-[14.28%] items-center justify-center"
                  >
                    <View className={`h-8 w-8 items-center justify-center rounded-full ${chosen ? "bg-brand" : ""}`}>
                      <Text className={`text-sm ${chosen ? "font-semibold text-white" : blocked ? "text-line" : "text-ink"}`}>{date}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
