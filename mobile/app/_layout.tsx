import "../global.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colorScheme } from "nativewind";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useAccountStatus } from "@/lib/account-status";
import { useI18n } from "@/lib/i18n";
import { useScanPref } from "@/lib/scan-pref";
import { themeVars, useTheme } from "@/lib/theme";

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 60_000, gcTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false, networkMode: "always" },
          mutations: { networkMode: "always" },
        },
      }),
  );
  const language = useI18n((state) => state.language);
  const languageReady = useI18n((state) => state.ready);
  const hydrateI18n = useI18n((state) => state.hydrate);
  const hydrateTheme = useTheme((state) => state.hydrate);
  const hydrateScanPref = useScanPref((state) => state.hydrate);
  const resolved = useTheme((state) => state.resolved);
  const colors = useTheme((state) => state.colors);

  useEffect(() => {
    void hydrateI18n();
    void hydrateTheme();
    void hydrateScanPref();
    void useAccountStatus.getState().hydrate();
  }, [hydrateI18n, hydrateTheme, hydrateScanPref]);

  useEffect(() => {
    colorScheme.set(resolved);
  }, [resolved]);

  return (
    <QueryClientProvider client={client}>
      <StatusBar style={resolved === "dark" ? "light" : "dark"} />
      <View style={[{ flex: 1, backgroundColor: colors.canvas }, themeVars[resolved]]}>
      {/* A new key draws every open screen again in the chosen language, where the person was. */}
      {languageReady ? <Stack
        key={language}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: "fade",
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="setup" />
        <Stack.Screen name="(app)" />
      </Stack> : null}
      </View>
    </QueryClientProvider>
  );
}
