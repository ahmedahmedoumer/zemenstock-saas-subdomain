import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ComponentType, ReactNode } from "react";
import { Text, View } from "react-native";
import { Appear } from "@/components/motion";
import { Button, shadow } from "@/components/ui";
import type { PackageModule } from "@/lib/api";
import { useActor } from "@/lib/actor";
import { authClient } from "@/lib/auth-client";
import { day, prettyDay } from "@/lib/format";
import { moduleLabels, recordModule, usePackage } from "@/lib/package";
import { queryKeys } from "@/lib/queries";

/** Shows the screen only when the stock's package and the person's role include the module. */
export function ModuleGate({ module, children }: { module: PackageModule | null; children: ReactNode }) {
  const pack = usePackage();
  if (!pack.has(module)) return <Closed module={module} byRole={pack.included(module)} />;
  return children;
}

export function withModule<Props extends object>(module: PackageModule, Screen: ComponentType<Props>) {
  return function GatedScreen(props: Props) {
    return (
      <ModuleGate module={module}>
        <Screen {...props} />
      </ModuleGate>
    );
  };
}

/** For the lists under More, where the route says which module the screen belongs to. */
export function withRecordModule<Props extends object>(Screen: ComponentType<Props>) {
  return function GatedRecordScreen(props: Props) {
    const params = useLocalSearchParams<{ kind: string }>();
    const kind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
    return (
      <ModuleGate module={recordModule(kind)}>
        <Screen {...props} />
      </ModuleGate>
    );
  };
}

function Closed({ module, byRole }: { module: PackageModule | null; byRole: boolean }) {
  const router = useRouter();
  const label = module ? moduleLabels[module] : "This page";
  return (
    <View className="flex-1 items-center justify-center bg-canvas p-6">
      <Appear style={{ width: "100%", maxWidth: 420 }}>
        <View style={shadow} className="items-center rounded-3xl bg-card p-6">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-brand/10">
            <SymbolView name={{ ios: "lock.fill", android: "lock", web: "lock" }} tintColor="#7c5cfc" size={26} />
          </View>
          <Text className="mt-4 text-center text-xl font-bold text-ink">{byRole ? "Not in your role" : "Not in your package"}</Text>
          <Text className="mb-5 mt-2 text-center text-[15px] leading-[22px] text-muted">
            {byRole
              ? `${label} is not part of your role. Ask the owner of this stock to add it.`
              : `${label} is not included in the package for this stock. Contact Zemen Stock to add it.`}
          </Text>
          <View className="w-full">
            <Button label="Go to dashboard" onPress={() => router.replace("/")} />
          </View>
        </View>
      </Appear>
    </View>
  );
}

/** Takes over the app once the package has run out. Nothing else can be opened until it is renewed. */
export function PackageExpired() {
  const router = useRouter();
  const client = useQueryClient();
  const pack = usePackage();
  const setActorId = useActor((state) => state.setActorId);
  const checking = client.isFetching({ queryKey: queryKeys.entitlements }) > 0;
  const ended = pack.expiresAt ? prettyDay(day(new Date(pack.expiresAt))) : null;

  async function signOut() {
    try {
      await authClient.signOut();
    } catch {
      // Leaving the screen matters more than the sign-out call reaching the server.
    }
    const { clearOfflineSession } = await import("@/lib/offline/session");
    await clearOfflineSession();
    client.clear();
    setActorId(null);
    router.replace("/login");
  }

  return (
    <View className="flex-1 items-center justify-center bg-canvas p-6">
      <Appear style={{ width: "100%", maxWidth: 420 }}>
        <View style={shadow} className="items-center rounded-3xl bg-card p-6">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-bad/10">
            <SymbolView name={{ ios: "clock.badge.exclamationmark", android: "event_busy", web: "event_busy" }} tintColor="#ef5350" size={28} />
          </View>
          <Text className="mt-4 text-center text-xl font-bold text-ink">Your package has expired</Text>
          <Text className="mt-2 text-center text-[15px] leading-[22px] text-muted">
            {pack.packageName ? `The ${pack.packageName} package` : "The package"} for this stock {ended ? `ended on ${ended}` : "has ended"}. Your records are safe,
            but nothing can be opened or changed until it is renewed.
          </Text>
          <Text className="mb-5 mt-2 text-center text-[15px] leading-[22px] text-muted">Contact Zemen Stock to renew it, then check again.</Text>
          <View className="w-full gap-2.5">
            <Button
              label={checking ? "Checking…" : "Check again"}
              disabled={checking}
              onPress={() => void client.invalidateQueries({ queryKey: queryKeys.entitlements })}
            />
            <Button label="Sign out" tone="plain" onPress={() => void signOut()} />
          </View>
        </View>
      </Appear>
    </View>
  );
}
