import { Skeleton } from "@/components/ui/skeleton";

export function SummaryCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="space-y-2.5 rounded-xl border border-border bg-card p-4"
        >
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-14" />
          <Skeleton className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({
  rows = 6,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div key={rowIdx} className="flex items-center gap-3 py-1.5">
          {Array.from({ length: cols }).map((_, colIdx) => (
            <Skeleton
              key={colIdx}
              className={`h-4 ${colIdx === 0 ? "w-1/4" : "flex-1"}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CatalogListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-9 w-20 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function AdminPageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      <SummaryCardsSkeleton count={4} />

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border p-3.5">
          <Skeleton className="h-9 w-64 rounded-lg" />
        </div>
        <TableRowsSkeleton rows={6} cols={5} />
      </div>
    </div>
  );
}

export function MobilePortalSkeleton() {
  return (
    <main
      className="min-h-screen bg-surface-canvas sm:py-6"
      aria-busy="true"
      aria-label="Loading portal"
    >
      <div className="bg-st-brand mx-auto flex min-h-screen w-full max-w-md flex-col overflow-clip sm:min-h-[820px] sm:rounded-3xl">
        <div className="space-y-3 px-5 pt-6 pb-5">
          <Skeleton className="h-3 w-36 bg-white/25" />
          <Skeleton className="h-7 w-48 bg-white/30" />
          <Skeleton className="h-3 w-44 bg-white/20" />
        </div>
        <section className="flex-1 space-y-4 rounded-t-[28px] bg-surface-canvas px-4 pt-5 pb-10">
          <CatalogListSkeleton count={5} />
        </section>
      </div>
    </main>
  );
}
