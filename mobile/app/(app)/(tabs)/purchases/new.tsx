import { useLocalSearchParams, useRouter } from "expo-router";
import { TradeEditor } from "@/components/trade-editor";

export default function NewPurchaseScreen() {
  const router = useRouter();
  const { scan, product, warehouse } = useLocalSearchParams<{ scan?: string; product?: string; warehouse?: string }>();
  return (
    <TradeEditor
      kind="purchase"
      scan={scan === "1"}
      productId={typeof product === "string" ? product : undefined}
      warehouseId={typeof warehouse === "string" ? warehouse : undefined}
      onDone={() => router.back()}
    />
  );
}
