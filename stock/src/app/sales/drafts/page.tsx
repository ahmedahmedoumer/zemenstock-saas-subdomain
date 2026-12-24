"use client";

import { TradeList } from "@/components/trade-list";
import { useAppearance } from "@/lib/appearance";

export default function DraftListPage() {
  const { t } = useAppearance();
  return (
    <TradeList
      kind="sale"
      onlyFulfillment="pending"
      heading={t("draftList")}
      createHref="/sales/drafts/new"
      createLabel={t("createDraft")}
    />
  );
}
