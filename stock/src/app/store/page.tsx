"use client";

import dynamic from "next/dynamic";

const StoreManageView = dynamic(() => import("@/components/store-manage-view").then((mod) => mod.StoreManageView), {
  loading: () => <p className="text-sm text-zinc-400">Loading store…</p>,
});

export default function StorePage() {
  return <StoreManageView />;
}
