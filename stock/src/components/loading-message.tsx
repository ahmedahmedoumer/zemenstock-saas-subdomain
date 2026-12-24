"use client";

import { useAppearance } from "@/lib/appearance";

export function LoadingMessage({ messageKey = "loading" }: { messageKey?: string }) {
  const { t } = useAppearance();
  return <p className="text-sm text-zinc-400">{t(messageKey)}</p>;
}