/** Counts tries per key, for a single server process. Every try counts until `clear` is called. */
export function createTryLimit(limit: number, windowMs: number) {
  const tries = new Map<string, { count: number; until: number }>();
  return {
    allow(key: string, now = Date.now()) {
      const known = tries.get(key);
      if (!known || known.until <= now) {
        if (tries.size > 10_000) for (const [old, entry] of tries) if (entry.until <= now) tries.delete(old);
        tries.set(key, { count: 1, until: now + windowMs });
        return true;
      }
      known.count += 1;
      return known.count <= limit;
    },
    clear(key: string) {
      tries.delete(key);
    },
  };
}
