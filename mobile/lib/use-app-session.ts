import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { persistOfflineSession, readOfflineSession, restoreOfflineSession, type OfflineAuthSession } from "@/lib/offline/session";
import { useSavedStock } from "@/lib/use-saved-stock";

type SessionUser = { id: string; email: string; name?: string | null };

export function useAppSession() {
  const auth = authClient.useSession();
  const savedStock = useSavedStock();
  const [offline, setOffline] = useState<OfflineAuthSession | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    if (auth.isPending || savedStock === undefined) return;
    if (auth.data?.user?.id && auth.data.user.email && savedStock) {
      void persistOfflineSession({
        userId: auth.data.user.id,
        email: auth.data.user.email,
        name: auth.data.user.name ?? null,
        tenantSlug: savedStock,
      }).catch(() => undefined);
      setOffline(null);
      return;
    }
    void restoreOfflineSession(savedStock ?? null)
      .then((record) => {
        if (!cancelled) setOffline(record);
      })
      .catch(() => {
        if (!cancelled) setOffline(null);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.data?.user?.email, auth.data?.user?.id, auth.data?.user?.name, auth.isPending, savedStock]);

  const liveUser = auth.data?.user;
  const cachedUser: SessionUser | null = offline
    ? { id: offline.userId, email: offline.email, name: offline.name }
    : null;
  const user = liveUser
    ? { id: liveUser.id, email: liveUser.email, name: liveUser.name }
    : cachedUser;
  const pending = auth.isPending || savedStock === undefined || (!auth.data && offline === undefined);

  return {
    data: user ? { user } : null,
    isPending: pending,
    savedStock,
    offline: Boolean(!auth.data && offline),
  };
}

export async function rememberSignedInSession(slug: string) {
  const current = await authClient.getSession();
  const user = current.data?.user;
  if (!user?.id || !user.email) {
    const saved = await readOfflineSession();
    if (saved) return saved;
    return null;
  }
  return persistOfflineSession({
    userId: user.id,
    email: user.email,
    name: user.name ?? null,
    tenantSlug: slug,
  });
}
