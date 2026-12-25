import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { AccountOff } from "@/components/account-off";
import { AppNotificationsProvider } from "@/components/app-notifications";
import { Assistant } from "@/components/assistant";
import { PackageExpired } from "@/components/module-gate";
import { SideMenu } from "@/components/side-menu";
import { SignedOutBanner, SyncEffects } from "@/components/sync-banner";
import { Loading } from "@/components/ui";
import { useAccountStatus } from "@/lib/account-status";
import { useActor } from "@/lib/actor";
import { getAccess, getCompanySettings, getPeople, onPackageExpired } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { tr } from "@/lib/i18n-text";
import { startConnectivity } from "@/lib/offline/connectivity";
import { prepareLocalStore } from "@/lib/offline/gateway";
import { usePackage } from "@/lib/package";
import { queryKeys, useAccess, useEntitlements } from "@/lib/queries";
import { uploadDeviceRoles } from "@/lib/roles";
import { useTheme } from "@/lib/theme";
import { useWide } from "@/lib/use-wide";
import { useAppSession } from "@/lib/use-app-session";

export default function AppLayout() {
  const { data: session, isPending, savedStock } = useAppSession();
  const client = useQueryClient();
  const setActorId = useActor((state) => state.setActorId);
  const colors = useTheme((state) => state.colors);
  const wide = useWide();
  const [actorReady, setActorReady] = useState(false);
  const [storeReady, setStoreReady] = useState(false);
  const userId = session?.user.id;
  const email = session?.user.email;
  const signedIn = Boolean(userId && savedStock);
  const entitlements = useEntitlements(signedIn && storeReady);
  const access = useAccess(signedIn && storeReady);
  const pack = usePackage();
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings, enabled: signedIn && storeReady });
  const switchedOff = useAccountStatus((state) => state.off);
  const expired = Boolean(entitlements.data?.expired);

  useEffect(
    () => onPackageExpired(() => void client.invalidateQueries({ queryKey: queryKeys.entitlements })),
    [client],
  );

  useEffect(() => {
    if (!signedIn) {
      setStoreReady(false);
      return;
    }
    let cancelled = false;
    prepareLocalStore()
      .then(() => startConnectivity())
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setStoreReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  // The stock's own wording can only be read after signing in.
  useEffect(() => {
    if (storeReady) void useI18n.getState().hydrate();
  }, [storeReady]);

  useEffect(() => {
    if (!userId || !email || !savedStock || !storeReady) {
      setActorId(null);
      setActorReady(false);
      return;
    }
    let cancelled = false;
    setActorReady(false);
    getPeople("user")
      .then((people) => {
        if (cancelled) return;
        const person = people.find((item) => (item.email ?? "").trim().toLowerCase() === email.trim().toLowerCase());
        setActorId(person?.id ?? userId);
        void getAccess()
          .then((access) => (access?.owner ? uploadDeviceRoles(people) : undefined))
          .catch(() => undefined);
      })
      .catch(() => {
        if (!cancelled) setActorId(userId);
      })
      .finally(() => {
        if (!cancelled) setActorReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [email, savedStock, setActorId, storeReady, userId]);

  const waiting = isPending || savedStock === undefined || Boolean(session && savedStock && (!storeReady || !actorReady || entitlements.isPending || access.isPending));
  if (!waiting && (!savedStock || !session)) return <Redirect href="/login" />;
  if (!waiting && switchedOff) return <AccountOff />;
  if (!waiting && expired) return <PackageExpired />;

  return (
    <AppNotificationsProvider>
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: colors.canvas }}>
    {wide && signedIn && !waiting ? <SideMenu /> : null}
    <View style={{ flex: 1 }}>
      {signedIn && storeReady && !waiting ? <SyncEffects /> : null}
      <SignedOutBanner />
      <Stack
        screenOptions={{
          headerTintColor: colors.ink,
          headerStyle: { backgroundColor: colors.card },
          contentStyle: { backgroundColor: colors.canvas },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="products/[id]" options={{ title: tr("Product") }} />
        <Stack.Screen name="sales/[id]" options={{ title: tr("Sale") }} />
        <Stack.Screen name="sales/edit" options={{ title: tr("Edit sale") }} />
        <Stack.Screen name="purchases/[id]" options={{ title: tr("Purchase") }} />
        <Stack.Screen name="purchases/edit" options={{ title: tr("Edit purchase") }} />
        <Stack.Screen name="expenses" options={{ title: tr("Expenses") }} />
        <Stack.Screen name="expenses-categories" options={{ title: tr("Expense categories") }} />
        <Stack.Screen name="reports" options={{ title: tr("Reports") }} />
        <Stack.Screen name="settings" options={{ title: tr("Settings") }} />
        <Stack.Screen name="sync" options={{ title: tr("Sync") }} />
      </Stack>
      {waiting ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
          <Loading />
        </View>
      ) : null}
      {pack.has("ai") && company.data?.assistantEnabled ? <Assistant /> : null}
    </View>
    </View>
    </AppNotificationsProvider>
  );
}
