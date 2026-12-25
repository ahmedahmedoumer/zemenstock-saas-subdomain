import { usePathname, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { exactSyncTime } from "@/components/header-actions";
import type { PackageModule } from "@/lib/api";
import { desktop, type UpdateStatus } from "@/lib/desktop/bridge";
import { useI18n } from "@/lib/i18n";
import { tr } from "@/lib/i18n-text";
import { useMenu } from "@/lib/menu";
import { usePackage } from "@/lib/package";
import { useSyncStore, wireSyncStore } from "@/lib/offline/sync-store";
import { privacyPolicyUrl } from "@/lib/account";
import { useDeleteAccount } from "@/lib/use-delete-account";
import { useLeaveStock } from "@/lib/use-leave-stock";
import { useAppSession } from "@/lib/use-app-session";
import { useTheme } from "@/lib/theme";

type Entry = { href: string; title: string; ios: string; android: string };

/** The menu of a wide window, in place of the phone's tab bar and its More page. */
export function SideMenu() {
  const path = usePathname();
  const router = useRouter();
  const pack = usePackage();
  const sections = useMenu();
  const { t } = useI18n();
  const colors = useTheme((state) => state.colors);
  const { data: session, savedStock } = useAppSession();
  const { leave, sheet } = useLeaveStock();
  const { deleteAccount, sheet: deleteSheet } = useDeleteAccount();
  const main: (Entry & { module?: PackageModule })[] = [
    { href: "/", title: t("home"), ios: "house", android: "home" },
    { href: "/products", title: t("products"), ios: "shippingbox", android: "inventory_2", module: "products" },
    { href: "/sales", title: t("sales"), ios: "cart", android: "shopping_cart", module: "sales" },
    { href: "/purchases", title: t("purchases"), ios: "doc.text", android: "receipt_long", module: "purchases" },
  ];
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  // Replacing keeps the menu flat: Back never walks through every page that was opened from it.
  const open = (href: string) => {
    if (path !== href) router.replace(href as never);
  };

  return (
    <View style={{ width: 236, backgroundColor: colors.card, borderRightWidth: 1, borderRightColor: colors.line }}>
      <View className="gap-0.5 px-4 pb-3 pt-4">
        <Text className="text-lg font-bold text-ink" numberOfLines={1}>{savedStock}</Text>
        <Text className="text-xs text-muted" numberOfLines={1}>{session?.user.email}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 16, gap: 2 }}>
        {main.filter((item) => pack.has(item.module ?? null)).map((item) => (
          <Item key={item.href} entry={item} active={active(item.href)} onPress={() => open(item.href)} />
        ))}
        {sections.map((section) => (
          <View key={section.title} style={{ gap: 2 }}>
            <Text className="px-3 pb-1 pt-4 text-[11px] font-semibold text-muted">{section.title}</Text>
            {section.tiles
              .filter((tile) => tile.href !== "/sync")
              .map((tile) => (
                <Item key={tile.href} entry={tile} active={active(tile.href)} onPress={() => open(tile.href)} />
              ))}
          </View>
        ))}
        <View className="pt-4">
          <Item entry={{ href: "", title: tr("Sign out"), ios: "rectangle.portrait.and.arrow.right", android: "logout" }} active={false} onPress={() => void leave()} />
          <Item entry={{ href: "", title: tr("Privacy policy"), ios: "hand.raised", android: "policy" }} active={false} onPress={() => void Linking.openURL(privacyPolicyUrl())} />
          <Item entry={{ href: "", title: tr("Delete account"), ios: "trash", android: "delete_forever" }} active={false} onPress={deleteAccount} />
        </View>
      </ScrollView>
      <UpdateNotice />
      <SyncStatus active={path === "/sync"} onPress={() => open("/sync")} />
      {sheet}
      {deleteSheet}
    </View>
  );
}

function Item({ entry, active, onPress }: { entry: Entry; active: boolean; onPress: () => void }) {
  const colors = useTheme((state) => state.colors);
  const [over, setOver] = useState(false);
  const tint = active ? colors.brand : colors.muted;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setOver(true)}
      onHoverOut={() => setOver(false)}
      style={{ backgroundColor: active ? `${colors.brand}1a` : over ? colors.canvas : "transparent" }}
      className="flex-row items-center gap-3 rounded-xl px-3 py-2"
    >
      <SymbolView name={{ ios: entry.ios as "cart", android: entry.android as "shopping_cart", web: entry.android as "shopping_cart" }} tintColor={tint} size={20} />
      <Text style={{ color: active ? colors.brand : colors.ink }} className={`flex-1 text-sm ${active ? "font-bold" : "font-medium"}`} numberOfLines={1}>
        {entry.title}
      </Text>
    </Pressable>
  );
}

/** Always in sight, so a person knows whether their work has reached the server. */
function SyncStatus({ active, onPress }: { active: boolean; onPress: () => void }) {
  const { online, syncing, pendingCount, conflictCount, lastSyncedAt, signedOut, progress } = useSyncStore();
  useEffect(() => wireSyncStore(), []);
  const [color, title] = signedOut
    ? ["#e39b2b", tr("Sign in again")]
    : conflictCount
      ? ["#ef5350", tr("Needs your decision")]
      : !online
        ? ["#e39b2b", tr("Offline")]
        : syncing
          ? ["#3b82f6", progress ? `${tr("Syncing")} ${progress.done}/${progress.total}` : tr("Syncing")]
          : pendingCount
            ? ["#e39b2b", tr("Not sent yet")]
            : ["#22a35a", tr("Synced")];
  return (
    <Pressable accessibilityRole="link" onPress={onPress} className={`gap-0.5 border-t border-line px-4 py-3 ${active ? "bg-tint" : ""}`}>
      <View className="flex-row items-center gap-2">
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />
        <Text className="flex-1 text-sm font-semibold text-ink" numberOfLines={1}>{title}</Text>
        {pendingCount + conflictCount ? <Text className="text-xs font-bold text-muted">{pendingCount + conflictCount}</Text> : null}
      </View>
      <Text className="text-[11px] text-muted" numberOfLines={1}>{tr("Last sync: {time}", { time: exactSyncTime(lastSyncedAt) })}</Text>
    </Pressable>
  );
}

function UpdateNotice() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    const app = desktop();
    if (!app) return;
    void app.update.status().then(setStatus);
    return app.update.onStatus(setStatus);
  }, []);
  if (status?.state !== "ready") return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => void desktop()?.update.install()} className="mx-3 mb-3 rounded-xl bg-brand px-3 py-2.5 active:opacity-80">
      <Text className="text-sm font-semibold text-white">{tr("Version {version} is ready", { version: status.version })}</Text>
      <Text className="text-xs text-white">{tr("Restart to update")}</Text>
    </Pressable>
  );
}
