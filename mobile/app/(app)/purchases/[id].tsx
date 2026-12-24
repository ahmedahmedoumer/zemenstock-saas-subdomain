import { useLocalSearchParams } from "expo-router";
import { withModule } from "@/components/module-gate";
import { TradeDetailView } from "@/components/trade-detail";
import { Loading, Message } from "@/components/ui";
import { tr } from "@/lib/i18n-text";
import { usePurchase } from "@/lib/queries";

function PurchaseDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const purchase = usePurchase(id ?? "");
  if (purchase.isPending) return <Loading />;
  if (purchase.isError || !purchase.data) return <Message title={tr("Could not load this purchase")} detail={purchase.error?.message} />;
  return <TradeDetailView kind="purchase" trade={purchase.data} />;
}

export default withModule("purchases", PurchaseDetailScreen);
