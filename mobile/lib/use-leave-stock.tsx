import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { Button } from "@/components/ui";
import { useActor } from "@/lib/actor";
import { authClient } from "@/lib/auth-client";
import { tr } from "@/lib/i18n-text";
import { unsentCount } from "@/lib/offline/engine";
import { clearOfflineSession } from "@/lib/offline/session";
import { useSyncStore } from "@/lib/offline/sync-store";
import { clearTenantSlug } from "@/lib/tenant";

type Options = { otherStock?: boolean };

/** Takes the login and the stock's records off this device. */
export function useForgetStock() {
  const router = useRouter();
  const client = useQueryClient();
  const setActorId = useActor((state) => state.setActorId);
  return async function forget({ otherStock }: Options = {}) {
    await clearOfflineSession();
    if (otherStock) await clearTenantSlug();
    try {
      await authClient.signOut();
    } catch {
      // The phone has already forgotten the login. Reaching the server is not needed for that.
    }
    client.clear();
    setActorId(null);
    router.replace("/login");
  };
}

/** Signing out removes the stock from the phone, so changes the server has not seen are pointed out first. */
export function useLeaveStock() {
  const forget = useForgetStock();
  const online = useSyncStore((state) => state.online);
  const [warning, setWarning] = useState<(Options & { count: number }) | null>(null);

  async function go(options: Options) {
    setWarning(null);
    await forget(options);
  }

  async function leave(options: Options = {}) {
    if (online && (await unsentCount().catch(() => 0))) await useSyncStore.getState().syncNow().catch(() => undefined);
    const count = await unsentCount().catch(() => 0);
    if (count) setWarning({ ...options, count });
    else await go(options);
  }

  const sheet = (
    <FormSheet visible={warning !== null} title={tr("Changes not sent yet")} onClose={() => setWarning(null)}>
      <Text className="text-[15px] leading-[22px] text-muted">
        {warning?.count === 1
          ? tr("1 change is only on this phone. Signing out deletes it for good. Connect to the internet and sync first to keep it.")
          : tr("{count} changes are only on this phone. Signing out deletes them for good. Connect to the internet and sync first to keep them.", {
              count: warning?.count ?? 0,
            })}
      </Text>
      <Button label={tr("Stay signed in")} onPress={() => setWarning(null)} />
      <Button label={tr("Delete and sign out")} tone="plain" onPress={() => void go(warning ?? {})} />
    </FormSheet>
  );

  return { leave, sheet };
}
