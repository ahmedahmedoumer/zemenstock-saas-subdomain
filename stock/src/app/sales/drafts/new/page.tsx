import { TradeForm } from "@/components/trade-form";

export default function CreateDraftPage() {
  return <TradeForm kind="sale" initialFulfillment="pending" heading="Create draft" />;
}
