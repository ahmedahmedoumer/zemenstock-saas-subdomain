import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Pressable, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tr } from "@/lib/i18n-text";
import { useSyncStore, wireSyncStore } from "@/lib/offline/sync-store";

/** Draws the screens again only when a sync brought something new. */
export function SyncEffects() {
  const client = useQueryClient();
  const revision = useSyncStore((state) => state.revision);
  const seen = useRef(revision);

  useEffect(() => {
    wireSyncStore();
  }, []);

  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    void client.invalidateQueries();
  }, [client, revision]);

  return null;
}

/** The login ran out. Work goes on from the phone, but nothing is sent until the person signs in again. */
export function SignedOutBanner() {
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const signedOut = useSyncStore((state) => state.signedOut);
  if (!signedOut || path === "/login") return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/login?again=1")}
      style={{ paddingTop: insets.top + 8 }}
      className="bg-amber-500 px-4 pb-2.5 active:opacity-80"
    >
      <Text className="text-center text-[13px] font-semibold text-white">{tr("Your login has expired. Tap to sign in again and send your changes.")}</Text>
    </Pressable>
  );
}

export function confirmationLabel(syncStatus?: string | null, confirmation?: string | null) {
  if (syncStatus === "conflict") return tr("Needs your decision");
  if (syncStatus === "failed") return tr("Could not be sent. It will be tried again.");
  if (syncStatus === "syncing") return tr("Sending");
  if (confirmation === "server" && syncStatus === "synced") return tr("Synced");
  return tr("Saved on this phone, waiting to be sent");
}
