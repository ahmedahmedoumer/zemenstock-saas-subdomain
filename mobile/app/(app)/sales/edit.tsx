import { useLocalSearchParams, useRouter } from "expo-router";
import { TradeEditor } from "@/components/trade-editor";

export default function EditSaleScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <TradeEditor kind="sale" editingId={typeof id === "string" ? id : undefined} onDone={() => router.back()} />;
}
