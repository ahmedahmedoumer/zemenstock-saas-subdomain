/** The shape of the portal while its code and the first figures arrive, so nothing jumps when they do. */
export function PortalSkeleton() {
  return (
    <div className="flex h-dvh flex-col bg-background" aria-busy="true" suppressHydrationWarning>
      <div className="h-16 shrink-0 border-b border-border bg-card md:h-20" />
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[var(--side-width)] shrink-0 flex-col bg-[var(--sidebar-bg)] md:flex">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="flex flex-1 flex-col items-center justify-center gap-2 border-b border-border">
              <div className="skeleton size-7" />
              <div className="skeleton h-3 w-16" />
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 space-y-4 p-4 md:px-8 md:py-7">
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="skeleton h-7 w-44" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton h-20" />
        ))}
      </div>
      <div className="skeleton h-72" />
    </div>
  );
}
