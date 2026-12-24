import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderActions } from "@/components/header-actions";
import { Appear, PressableScale } from "@/components/motion";
import { shadow } from "@/components/ui";
import { useActor } from "@/lib/actor";
import type { PackageModule } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useAppSession } from "@/lib/use-app-session";
import { useI18n } from "@/lib/i18n";
import { usePackage } from "@/lib/package";
import { useTheme } from "@/lib/theme";
import { clearOfflineSession } from "@/lib/offline/session";
import { clearTenantSlug } from "@/lib/tenant";
import { storefrontEnabled } from "@/lib/storefront";
import { useSavedStock } from "@/lib/use-saved-stock";

type Href = "/more/people" | "/expenses" | "/reports" | "/settings" | "/sync" | "/more/hrm" | `/more/records/${string}`;
type Tile = { href: Href; title: string; ios: string; android: string; color: string; module?: PackageModule };
type Section = { title: string; tiles: Tile[] };

const sections: Section[] = [
  {
    title: "Stock",
    tiles: [
      { href: "/more/records/sale-returns", title: "Sales returns", ios: "arrow.uturn.backward", android: "undo", color: "#e39b2b", module: "sales-return" },
      { href: "/more/records/purchase-returns", title: "Purchase returns", ios: "arrow.uturn.forward", android: "redo", color: "#7c5cfc", module: "purchase-return" },
      { href: "/more/records/adjustments", title: "Adjustments", ios: "slider.horizontal.3", android: "tune", color: "#3b82f6", module: "adjustment" },
      { href: "/more/records/transfers", title: "Transfers", ios: "arrow.left.arrow.right", android: "swap_horiz", color: "#22a35a", module: "transfer" },
      { href: "/more/records/quotations", title: "Quotations", ios: "doc.plaintext.fill", android: "request_quote", color: "#e39b2b", module: "quotations" },
    ],
  },
  {
    title: "Money",
    tiles: [
      { href: "/expenses", title: "Expenses", ios: "creditcard.fill", android: "receipt_long", color: "#ef5350", module: "expenses" },
      { href: "/more/records/accounting", title: "Accounting", ios: "building.columns.fill", android: "account_balance", color: "#3b82f6", module: "accounting" },
      { href: "/reports", title: "Reports", ios: "chart.pie.fill", android: "analytics", color: "#3b82f6", module: "reports" },
    ],
  },
  {
    title: "People & team",
    tiles: [
      { href: "/more/people", title: "People", ios: "person.2.fill", android: "group", color: "#22a35a", module: "people" },
      { href: "/more/hrm", title: "HRM", ios: "person.text.rectangle.fill", android: "badge", color: "#7c5cfc", module: "hrm" },
    ],
  },
  {
    title: "Channels",
    tiles: [
      { href: "/more/records/store", title: "Store", ios: "storefront.fill", android: "storefront", color: "#7c5cfc", module: "store" },
      { href: "/more/records/sms", title: "SMS", ios: "message.fill", android: "sms", color: "#e39b2b", module: "sms" },
    ],
  },
  {
    title: "App",
    tiles: [
      { href: "/sync", title: "Sync", ios: "arrow.triangle.2.circlepath", android: "sync", color: "#3b82f6" },
      { href: "/settings", title: "Settings", ios: "gearshape.fill", android: "settings", color: "#6b7280" },
    ],
  },
];

export default function MoreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const setActorId = useActor((state) => state.setActorId);
  const session = useAppSession();
  const stock = useSavedStock();
  const pack = usePackage();
  const { t } = useI18n();
  const colors = useTheme((state) => state.colors);
  const name = session.data?.user.name?.trim() || session.data?.user.email?.split("@")[0] || "there";
  const visibleSections = sections
    .map((section) => ({
      ...section,
      tiles: section.tiles.filter((tile) => (tile.module !== "store" || storefrontEnabled()) && pack.has(tile.module ?? null)),
    }))
    .filter((section) => section.tiles.length > 0);

  async function signOut() {
    await authClient.signOut();
    await clearOfflineSession();
    client.clear();
    setActorId(null);
    router.replace("/login");
  }

  async function openAnotherStock() {
    await clearTenantSlug();
    await clearOfflineSession();
    try {
      await authClient.signOut();
    } catch {
      // The saved stock is already cleared, so the next screen can attach a different one.
    }
    client.clear();
    setActorId(null);
    router.replace("/login");
  }

  let tileIndex = 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top + 14, backgroundColor: colors.header }} className="flex-row items-center justify-between gap-3 px-5 pb-4">
        <Text style={{ color: colors.headerText }} className="min-w-0 flex-1 text-xl font-bold">
          {t("more")}
        </Text>
        <HeaderActions tone="header" />
      </View>
      <ScrollView className="flex-1" contentContainerClassName="gap-5 p-4 pb-8">
        <View style={[shadow, { backgroundColor: colors.card }]} className="flex-row items-center gap-3 rounded-2xl p-4">
          <View className="h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: `${colors.brand}22` }}>
            <SymbolView name={{ ios: "person.fill", android: "person", web: "person" }} tintColor={colors.brand} size={24} />
          </View>
          <View className="flex-1">
            <Text style={{ color: colors.ink }} className="text-lg font-bold" numberOfLines={1}>
              Selam, {name}
            </Text>
            <Text style={{ color: colors.muted }} className="text-[13px]" numberOfLines={1}>
              {stock ? `${stock} · ${session.data?.user.email ?? ""}` : session.data?.user.email}
            </Text>
          </View>
        </View>

        {visibleSections.map((section) => (
          <View key={section.title} className="gap-2.5">
            <Text style={{ color: colors.muted }} className="px-1 text-[12px] font-bold uppercase tracking-[0.08em]">
              {section.title}
            </Text>
            <View className="flex-row flex-wrap" style={{ columnGap: "2.75%" }}>
              {section.tiles.map((tile) => {
                const index = tileIndex;
                tileIndex += 1;
                return (
                  <Appear key={tile.href} index={index} style={{ width: "31.5%", marginBottom: 12 }}>
                    <PressableScale
                      accessibilityLabel={tile.title === "Settings" ? t("settings") : tile.title}
                      onPress={() => router.push(tile.href as never)}
                      contentStyle={[shadow, { backgroundColor: colors.card }]}
                      className="min-h-[108px] items-center justify-center rounded-2xl px-2 py-4"
                    >
                      <SymbolView
                        name={{ ios: tile.ios as "cart", android: tile.android as "shopping_cart", web: tile.android as "shopping_cart" }}
                        tintColor={tile.color}
                        size={32}
                      />
                      <Text style={{ color: colors.ink }} className="mt-3 text-center text-[13px] leading-[17px]" numberOfLines={2}>
                        {tile.title === "Settings" ? t("settings") : tile.title}
                      </Text>
                    </PressableScale>
                  </Appear>
                );
              })}
            </View>
          </View>
        ))}

        <View className="gap-2.5">
          <Text style={{ color: colors.muted }} className="px-1 text-[12px] font-bold uppercase tracking-[0.08em]">
            Account
          </Text>
          <View style={[shadow, { backgroundColor: colors.card }]} className="overflow-hidden rounded-2xl">
            <AccountRow label="Open a different stock" ios="arrow.triangle.2.circlepath" android="sync_alt" color={colors.ink} onPress={() => void openAnotherStock()} />
            <View style={{ backgroundColor: colors.line }} className="mx-4 h-px" />
            <AccountRow label="Sign out" ios="rectangle.portrait.and.arrow.right" android="logout" color="#ef5350" onPress={() => void signOut()} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function AccountRow({ label, ios, android, color, onPress }: { label: string; ios: string; android: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 px-4 py-4 active:bg-canvas">
      <SymbolView name={{ ios: ios as "cart", android: android as "shopping_cart", web: android as "shopping_cart" }} tintColor={color} size={20} />
      <Text style={{ color }} className="flex-1 text-base font-semibold">
        {label}
      </Text>
    </Pressable>
  );
}
