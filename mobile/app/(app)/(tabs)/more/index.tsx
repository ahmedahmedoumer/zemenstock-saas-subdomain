import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderActions } from "@/components/header-actions";
import { Appear, PressableScale } from "@/components/motion";
import { shadow } from "@/components/ui";
import { privacyPolicyUrl } from "@/lib/account";
import { tr } from "@/lib/i18n-text";
import { useAppSession } from "@/lib/use-app-session";
import { useI18n } from "@/lib/i18n";
import { useMenu } from "@/lib/menu";
import { useTheme } from "@/lib/theme";
import { useDeleteAccount } from "@/lib/use-delete-account";
import { useLeaveStock } from "@/lib/use-leave-stock";
import { useSavedStock } from "@/lib/use-saved-stock";

export default function MoreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useAppSession();
  const stock = useSavedStock();
  const { t } = useI18n();
  const colors = useTheme((state) => state.colors);
  const name = session.data?.user.name?.trim() || session.data?.user.email?.split("@")[0] || "there";
  const visibleSections = useMenu();

  const { leave, sheet } = useLeaveStock();
  const { deleteAccount, sheet: deleteSheet } = useDeleteAccount();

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
            <Text style={{ color: colors.ink }} className="text-lg font-bold" numberOfLines={1}>{tr("Selam, {name}", { name })}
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
                      accessibilityLabel={tile.title}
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
                        {tile.title}
                      </Text>
                    </PressableScale>
                  </Appear>
                );
              })}
            </View>
          </View>
        ))}

        <View className="gap-2.5">
          <Text style={{ color: colors.muted }} className="px-1 text-[12px] font-bold uppercase tracking-[0.08em]">{tr("Account")}</Text>
          <View style={[shadow, { backgroundColor: colors.card }]} className="overflow-hidden rounded-2xl">
            <AccountRow label={tr("Open a different stock")} ios="arrow.triangle.2.circlepath" android="sync_alt" color={colors.ink} onPress={() => void leave({ otherStock: true })} />
            <View style={{ backgroundColor: colors.line }} className="mx-4 h-px" />
            <AccountRow label={tr("Sign out")} ios="rectangle.portrait.and.arrow.right" android="logout" color="#ef5350" onPress={() => void leave()} />
            <View style={{ backgroundColor: colors.line }} className="mx-4 h-px" />
            <AccountRow label={tr("Privacy policy")} ios="hand.raised" android="policy" color={colors.ink} onPress={() => void Linking.openURL(privacyPolicyUrl())} />
            <View style={{ backgroundColor: colors.line }} className="mx-4 h-px" />
            <AccountRow label={tr("Delete account")} ios="trash" android="delete_forever" color="#ef5350" onPress={deleteAccount} />
          </View>
        </View>
      </ScrollView>
      {sheet}
      {deleteSheet}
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
