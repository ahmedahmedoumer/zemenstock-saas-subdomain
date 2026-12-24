import { Tabs, router } from "expo-router";
import { NavigationBar } from "expo-navigation-bar";
import { SymbolView } from "expo-symbols";
import { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PackageModule } from "@/lib/api";
import { usePackage } from "@/lib/package";
import { useTheme } from "@/lib/theme";
import { useWide } from "@/lib/use-wide";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const idle = "rgba(255,255,255,0.6)";
const sidePadding = 4;

const icons: Record<string, { ios: string; android: string }> = {
  index: { ios: "house", android: "home" },
  products: { ios: "shippingbox", android: "inventory_2" },
  sales: { ios: "cart", android: "shopping_cart" },
  purchases: { ios: "doc.text", android: "receipt_long" },
  more: { ios: "square.grid.2x2", android: "grid_view" },
};

/** Tabs that belong to a package module disappear when the package leaves the module off. */
const tabModules: Record<string, PackageModule> = {
  products: "products",
  sales: "sales",
  purchases: "purchases",
};

export function AppTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const wide = useWide();
  const pack = usePackage();
  const colors = useTheme((state) => state.colors);
  const safeArea = useSafeAreaInsets();
  const brand = colors.brand;
  const systemBar = Platform.OS === "android" ? "#000000" : brand;
  // Gesture navigation reports a short inset, and the three-button bar reports a taller one.
  const bottomInset = Math.max(insets.bottom, safeArea.bottom);
  const routes = state.routes.filter((route) => pack.has(tabModules[route.name] ?? null));
  const focusedKey = state.routes[state.index]?.key;

  // The side menu lists the same pages there.
  if (wide) return null;
  return (
    <View style={{ backgroundColor: systemBar }}>
      <NavigationBar style="light" />
      <View style={[styles.bar, { backgroundColor: brand }]}>
        {routes.map((route) => {
          const focused = route.key === focusedKey;
          const options = descriptors[route.key]?.options;
          const label = typeof options?.title === "string" ? options.title : route.name;
          return (
            <TabItem
              key={route.key}
              name={route.name}
              label={label}
              focused={focused}
              onPress={() => {
                const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (event.defaultPrevented) return;
                // More should always open the categorized main menu, never a leftover return screen.
                if (route.name === "more") {
                  router.replace("/more" as never);
                  return;
                }
                if (!focused) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
            />
          );
        })}
      </View>
      <View style={{ height: bottomInset, backgroundColor: systemBar }} />
    </View>
  );
}

function TabItem({
  name,
  label,
  focused,
  onPress,
  onLongPress,
}: {
  name: string;
  label: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const icon = icons[name] ?? icons.more;
  const color = focused ? "#ffffff" : idle;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.tab}
    >
      <SymbolView
        name={{ ios: icon.ios as "cart", android: icon.android as "shopping_cart", web: icon.android as "shopping_cart" }}
        tintColor={color}
        size={24}
      />
      <Text style={{ color }} className={`mt-1 text-[12px] ${focused ? "font-extrabold" : "font-semibold"}`} numberOfLines={1}>
        {label}
      </Text>
      <View style={[styles.indicator, { opacity: focused ? 1 : 0 }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    paddingHorizontal: sidePadding,
    paddingTop: 6,
    paddingBottom: 6,
    shadowColor: "#1f2a44",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  indicator: {
    marginTop: 4,
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#ffffff",
  },
});
