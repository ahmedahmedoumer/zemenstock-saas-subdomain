import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { withModule } from "@/components/module-gate";
import { PaymentSheet, PaymentTarget } from "@/components/payment-sheet";
import { TradeDetailView } from "@/components/trade-detail";
import { Loading, Message } from "@/components/ui";
import { tr } from "@/lib/i18n-text";
import { useSale } from "@/lib/queries";

function SaleDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const sale = useSale(id ?? "");
  const [paying, setPaying] = useState<PaymentTarget | null>(null);
  if (sale.isPending) return <Loading />;
  if (sale.isError || !sale.data) return <Message title={tr("Could not load this sale")} detail={sale.error?.message} />;
  const trade = sale.data;
  return (
    <>
      <TradeDetailView kind="sale" trade={trade} onPay={() => setPaying({ id: trade.id, reference: trade.reference, due: trade.due })} />
      <PaymentSheet target={paying} onClose={() => setPaying(null)} />
    </>
  );
}

export default withModule("sales", SaleDetailScreen);
