import { useRouter } from "expo-router";
import { createContext, ReactNode, useContext, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { BottomSheet } from "@/components/motion";
import { NamedRecord, Product, Trade } from "@/lib/api";
import { money } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { usePackage } from "@/lib/package";
import { useAdjustments, useProducts, usePurchases, useSales, useTransfers } from "@/lib/queries";
import { isLowStock, quantityOf } from "@/lib/stock";

const NotificationsContext = createContext<{ open: () => void; count: number }>({ open: () => undefined, count: 0 });

export function useAppNotifications() {
  return useContext(NotificationsContext);
}

export function AppNotificationsProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pack = usePackage();
  const [visible, setVisible] = useState(false);
  const canSell = pack.has("sales");
  const canBuy = pack.has("purchases");
  const products = useProducts();
  const sales = useSales(canSell);
  const purchases = usePurchases(canBuy);
  const adjustments = useAdjustments(pack.has("adjustment"));
  const transfers = useTransfers(pack.has("transfer"));
  const lowStock = useMemo(
    () =>
      (products.data ?? [])
        .filter((product) => isLowStock(product, ""))
        .sort((left, right) => quantityOf(left, "") - quantityOf(right, "")),
    [products.data],
  );
  const count = lowStock.length;

  return (
    <NotificationsContext.Provider value={{ open: () => setVisible(true), count }}>
      {children}
      <NotificationsSheet
        visible={visible}
        onClose={() => setVisible(false)}
        lowStock={lowStock}
        canSell={canSell}
        sales={sales.data ?? []}
        purchases={purchases.data ?? []}
        adjustments={adjustments.data ?? []}
        transfers={transfers.data ?? []}
        showSales={canSell}
        showPurchases={canBuy}
        showAdjustments={pack.has("adjustment")}
        showTransfers={pack.has("transfer")}
        onOpen={(href) => {
          setVisible(false);
          router.push(href as never);
        }}
        onReorder={(productId, warehouseId) => {
          setVisible(false);
          const params = new URLSearchParams({ product: productId });
          if (warehouseId) params.set("warehouse", warehouseId);
          router.push(`/sales/new?${params.toString()}` as never);
        }}
      />
    </NotificationsContext.Provider>
  );
}

function NotificationsSheet({
  visible,
  onClose,
  lowStock,
  canSell,
  sales,
  purchases,
  adjustments,
  transfers,
  showSales,
  showPurchases,
  showAdjustments,
  showTransfers,
  onOpen,
  onReorder,
}: {
  visible: boolean;
  onClose: () => void;
  lowStock: Product[];
  canSell: boolean;
  sales: Trade[];
  purchases: Trade[];
  adjustments: NamedRecord[];
  transfers: NamedRecord[];
  showSales: boolean;
  showPurchases: boolean;
  showAdjustments: boolean;
  showTransfers: boolean;
  onOpen: (href: string) => void;
  onReorder: (productId: string, warehouseId?: string) => void;
}) {
  type Row = { key: string; title: string; detail: string; at: number; alert?: boolean; onPress: () => void };
  const rows: Row[] = [];
  const alerts: Row[] = [];
  for (const product of lowStock.slice(0, 50)) {
    const low = product.stocks.find((stock) => stock.tracked && stock.stockAlert != null && stock.qty <= (stock.stockAlert ?? 0));
    alerts.push({
      key: `stock-${product.id}`,
      title: product.name,
      detail: tr("Stock alert · {warehouseName} · {qty} left", { warehouseName: low?.warehouseName ?? product.warehouseName, qty: low?.qty ?? quantityOf(product, "") }),
      at: 0,
      alert: true,
      onPress: () => (canSell ? onReorder(product.id, low?.warehouseId ?? product.warehouseId) : onOpen(`/products/${product.id}`)),
    });
  }
  if (showSales) {
    for (const sale of sales.slice(0, 8)) {
      rows.push({
        key: `sale-${sale.id}`,
        title: sale.reference,
        detail: tr("Sale · {partyName} · {grandTotal}", { partyName: sale.partyName, grandTotal: money(sale.grandTotal) }),
        at: Date.parse(sale.date) || 0,
        onPress: () => onOpen(`/sales/${sale.id}`),
      });
    }
  }
  if (showPurchases) {
    for (const purchase of purchases.slice(0, 8)) {
      rows.push({
        key: `purchase-${purchase.id}`,
        title: purchase.reference,
        detail: tr("Purchase · {partyName} · {grandTotal}", { partyName: purchase.partyName, grandTotal: money(purchase.grandTotal) }),
        at: Date.parse(purchase.date) || 0,
        onPress: () => onOpen(`/purchases/${purchase.id}`),
      });
    }
  }
  if (showAdjustments) {
    for (const adjustment of adjustments.slice(0, 8)) {
      rows.push({
        key: `adj-${adjustment.id}`,
        title: adjustment.reference ?? tr("Adjustment"),
        detail: tr("Adjustment · {warehouseName}", { warehouseName: adjustment.warehouseName ?? "" }),
        at: Date.parse(adjustment.createdAt ?? "") || 0,
        onPress: () => onOpen(`/more/records/adjustments/${adjustment.id}`),
      });
    }
  }
  if (showTransfers) {
    for (const transfer of transfers.slice(0, 8)) {
      rows.push({
        key: `tr-${transfer.id}`,
        title: transfer.reference ?? tr("Transfer"),
        detail: tr("Transfer · {fromWarehouseName} → {toWarehouseName} · {status}", { fromWarehouseName: transfer.fromWarehouseName ?? "", toWarehouseName: transfer.toWarehouseName ?? "", status: tr(transfer.status ?? "") }),
        at: Date.parse(transfer.createdAt ?? "") || 0,
        onPress: () => onOpen(`/more/records/transfers/${transfer.id}`),
      });
    }
  }
  rows.sort((left, right) => right.at - left.at);
  // What the bell counts comes first. Newer sales must not push it out of the list.
  const shown = [...alerts, ...rows.slice(0, 24)];

  return (
    <BottomSheet visible={visible} onClose={onClose} fill>
      <View className="flex-1 px-4">
        <Text className="text-xl font-bold text-ink">{tr("Notifications")}</Text>
        <Text className="mb-3 mt-1 text-sm text-muted">{tr("Sales, purchases, adjustments, transfers, and stock alerts")}</Text>
        <ScrollView className="flex-1" contentContainerClassName="pb-4">
          {shown.length === 0 ? <Text className="py-8 text-center text-sm text-muted">{tr("No notifications yet.")}</Text> : null}
          {shown.map((row) => (
            <Pressable key={row.key} onPress={row.onPress} className="border-t border-line py-3 active:opacity-70">
              <Text className="text-[15px] font-semibold text-ink">{row.title}</Text>
              <Text className={`text-[13px] ${row.alert ? "font-semibold text-bad" : "text-muted"}`}>{row.detail}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </BottomSheet>
  );
}
