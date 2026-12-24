import { Image } from "expo-image";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInRight, FadeOutLeft } from "react-native-reanimated";
import { useI18n } from "@/lib/i18n";
import { readOnboardingDone, writeOnboardingDone } from "@/lib/prefs";
import { useTheme } from "@/lib/theme";

const slides = [
  { title: "welcomeTitle", body: "welcomeBody" },
  { title: "onboardSalesTitle", body: "onboardSalesBody" },
  { title: "onboardStockTitle", body: "onboardStockBody" },
  { title: "onboardReadyTitle", body: "onboardReadyBody" },
] as const;

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { t } = useI18n();
  const colors = useTheme((state) => state.colors);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  const [index, setIndex] = useState(0);
  const slide = slides[index]!;
  const last = index === slides.length - 1;

  useEffect(() => {
    let cancelled = false;
    readOnboardingDone().then((value) => {
      if (cancelled) return;
      setDone(value);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const dots = useMemo(
    () =>
      slides.map((_, item) => (
        <View
          key={item}
          style={{
            width: item === index ? 22 : 8,
            height: 8,
            borderRadius: 999,
            backgroundColor: item === index ? colors.brand : colors.line,
          }}
        />
      )),
    [colors.brand, colors.line, index],
  );

  async function finish() {
    await writeOnboardingDone();
    router.replace("/login");
  }

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;
  if (done) return <Redirect href="/login" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }}>
      <View style={{ alignItems: "flex-end", paddingHorizontal: 20 }}>
        <Pressable onPress={() => void finish()} accessibilityRole="button">
          <Text style={{ color: colors.muted, fontSize: 15, fontWeight: "600" }}>{t("skip")}</Text>
        </Pressable>
      </View>

      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 28 }}>
        <Animated.View key={slide.title} entering={FadeInRight.duration(220)} exiting={FadeOutLeft.duration(160)} style={{ alignItems: "center", gap: 18 }}>
          <Image source={require("../assets/images/icon.png")} style={{ width: Math.min(168, width * 0.42), height: Math.min(168, width * 0.42), borderRadius: 36 }} contentFit="cover" />
          <Text style={{ color: colors.ink, fontSize: 28, fontWeight: "800", textAlign: "center" }}>{t(slide.title)}</Text>
          <Text style={{ color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: "center", maxWidth: 340 }}>{t(slide.body)}</Text>
        </Animated.View>
      </View>

      <View style={{ gap: 18, paddingHorizontal: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>{dots}</View>
        <Pressable
          onPress={() => {
            if (last) void finish();
            else setIndex((value) => value + 1);
          }}
          style={{ backgroundColor: colors.brand, borderRadius: 16, paddingVertical: 16, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{last ? t("getStarted") : t("continue")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
