/** The shape of the portal while its code and the first figures arrive, so nothing jumps when they do. */
export function PortalSkeleton() {
  return (
    <div className="flex h-dvh bg-background" aria-busy="true" suppressHydrationWarning>
      <div className="hidden w-60 shrink-0 space-y-3 border-r border-border p-4 md:block">
        <div className="skeleton h-9 w-32" />
        <div className="h-3" />
        {Array.from({ length: 9 }, (_, index) => (
          <div key={index} className="skeleton h-8" />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="h-16 border-b border-border" />
        <div className="space-y-4 p-4 md:p-6">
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
