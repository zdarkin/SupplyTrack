import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <div
      className="min-h-screen bg-surface-canvas"
      aria-busy="true"
      aria-label="Loading settings"
    >
      <div className="bg-st-brand h-20" />
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    </div>
  );
}
