"use client";

import dynamic from "next/dynamic";

const SmsView = dynamic(() => import("@/components/sms-view").then((mod) => mod.SmsView), {
  loading: () => <p className="text-sm text-zinc-400">Loading…</p>,
});

export default function SmsPage() {
  return <SmsView />;
}
