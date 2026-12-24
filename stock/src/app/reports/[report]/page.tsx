"use client";

import dynamic from "next/dynamic";

const ReportsView = dynamic(() => import("@/components/reports-view").then((mod) => mod.ReportsView), {
  loading: () => <p className="text-sm text-zinc-400">Loading report…</p>,
});

export default function ReportPage() {
  return <ReportsView />;
}
