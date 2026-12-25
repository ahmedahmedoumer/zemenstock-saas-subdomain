import { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { PaymentStatus } from "@/lib/api";
import { tr, trMessage } from "@/lib/i18n-text";

export const shadow = {
  shadowColor: "#1f2a44",
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
} as const;

export function Screen({ children }: { children: ReactNode }) {
  return <View className="flex-1 bg-canvas">{children}</View>;
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <View style={shadow} className="rounded-2xl bg-card p-4">
      {children}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboard,
  secure,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboard?: "default" | "email-address" | "decimal-pad" | "phone-pad" | "number-pad";
  secure?: boolean;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-muted">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9aa3b5"
        autoCapitalize="none"
        keyboardType={keyboard ?? "default"}
        secureTextEntry={secure}
        className="rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
      />
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  tone = "brand",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "brand" | "plain" | "danger";
}) {
  const surface = { brand: "bg-brand", plain: "border border-line bg-card", danger: "bg-bad" }[tone];
  const ink = tone === "plain" ? "text-ink" : "text-white";
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.7 : 1 })}
      className={`items-center rounded-xl px-4 py-3 ${surface}`}
    >
      <Text className={`text-base font-semibold ${ink}`}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ status }: { status: PaymentStatus }) {
  const background = status === "paid" ? "bg-good/15" : status === "partial" ? "bg-amber-100" : "bg-bad/15";
  const ink = status === "paid" ? "text-good" : status === "partial" ? "text-amber-700" : "text-bad";
  return (
    <View className={`mt-1 self-start rounded-full px-2 py-0.5 ${background}`}>
      <Text className={`text-xs font-semibold capitalize ${ink}`}>{tr(status)}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-canvas">
      <ActivityIndicator color="#7c5cfc" />
    </View>
  );
}

export function Message({ title, detail, fill = true }: { title: string; detail?: string | null; fill?: boolean }) {
  return (
    <View className={`${fill ? "flex-1" : "px-6 py-16"} items-center justify-center bg-canvas`}>
      <Text className="text-center text-base font-semibold text-ink">{title}</Text>
      {detail ? <Text className="mt-2 text-center text-sm text-muted">{trMessage(detail)}</Text> : null}
    </View>
  );
}

export function FormFooter({ children }: { children: ReactNode }) {
  return <View className="gap-3 border-t border-line bg-card px-4 py-3">{children}</View>;
}

export function Notice({ text }: { text: string }) {
  return (
    <View className="rounded-xl bg-bad/10 px-3 py-2">
      <Text className="text-sm text-bad">{trMessage(text)}</Text>
    </View>
  );
}
