import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { readOnboardingDone } from "@/lib/prefs";
import { useTheme } from "@/lib/theme";
import { useAppSession } from "@/lib/use-app-session";

export default function Index() {
  const colors = useTheme((state) => state.colors);
  const { data: session, isPending, savedStock } = useAppSession();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    readOnboardingDone()
      .then((value) => {
        if (!cancelled) setOnboarded(value);
      })
      .catch(() => {
        if (!cancelled) setOnboarded(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (onboarded === null || isPending || savedStock === undefined) {
    return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;
  }
  if (!onboarded) return <Redirect href="/onboarding" />;
  if (session && savedStock) return <Redirect href="/(app)/(tabs)" />;
  return <Redirect href="/login" />;
}
