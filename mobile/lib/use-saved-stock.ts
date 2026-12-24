import { useEffect, useState } from "react";
import { readTenantSlug } from "@/lib/tenant";

export function useSavedStock() {
  const [slug, setSlug] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    readTenantSlug()
      .then((value) => {
        if (!cancelled) setSlug(value?.trim() || null);
      })
      .catch(() => {
        if (!cancelled) setSlug(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return slug;
}
