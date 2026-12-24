import { Image } from "expo-image";
import { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

/** The frame of the sign-in, registration, and first setup screens. */
export function AccessScreen({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useTheme((state) => state.colors);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
      >
        <View className="w-full max-w-[520px] gap-5 self-center">
          <View className="flex-row items-center justify-between">
            <Image source={require("../assets/images/icon.png")} style={{ width: 64, height: 64, borderRadius: 16 }} contentFit="cover" />
            <LanguageChoice />
          </View>
          <View>
            <Text className="text-3xl font-bold text-ink">{title}</Text>
            <Text className="mt-1 text-base text-muted">{hint}</Text>
          </View>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function languageName(code: string) {
  return code === "am" ? "አማርኛ" : code === "en" ? "English" : code.toUpperCase();
}

export function LanguageChoice() {
  const { language, setLanguage } = useI18n();
  return (
    <View className="flex-row rounded-2xl bg-card p-1">
      {["en", "am"].map((code) => (
        <Pressable
          key={code}
          accessibilityRole="button"
          accessibilityState={{ selected: language === code }}
          onPress={() => void setLanguage(code)}
          className={`rounded-xl px-3 py-2 ${language === code ? "bg-brand" : ""}`}
        >
          <Text className={`text-sm font-semibold ${language === code ? "text-white" : "text-muted"}`}>{languageName(code)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
