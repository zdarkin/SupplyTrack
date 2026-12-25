import {
  getCounterLogbookMetrics,
  listClearanceHoldRecords,
  listHydratedBorrowings,
} from "@/lib/borrowings";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  getCounterMetricsFromSqlite,
  listBorrowingsFromSqlite,
  listClearanceHoldsFromSqlite,
} from "@/lib/desktop-sqlite";
import { ReturnInspection } from "@/components/admin/return-inspection";

export const dynamic = "force-dynamic";

interface ReturnsPageProps {
  searchParams?: {
    id?: string;
    tab?: string;
  };
}

export default async function AdminReturnsPage({
  searchParams,
}: ReturnsPageProps) {
  const rawTab = searchParams?.tab;
  const initialTab =
    rawTab === "holds" ||
    rawTab === "completed" ||
    rawTab === "clearance" ||
    rawTab === "pending"
      ? rawTab
      : "pending";

  const parsedId = searchParams?.id ? Number(searchParams.id) : null;
  const initialOpenBorrowingId =
    parsedId && Number.isInteger(parsedId) && parsedId !== 0 ? parsedId : null;

  if (isDesktopMode()) {
    const borrowings = listBorrowingsFromSqlite();
    const metrics = getCounterMetricsFromSqlite(borrowings);
    const holds = listClearanceHoldsFromSqlite(borrowings);

    return (
      <ReturnInspection
        initialBorrowings={borrowings}
        initialMetrics={metrics}
        initialHolds={holds}
        initialTab={initialTab}
        initialOpenBorrowingId={initialOpenBorrowingId}
      />
    );
  }

  const borrowings = await listHydratedBorrowings();
  const [metrics, holds] = await Promise.all([
    getCounterLogbookMetrics(borrowings),
    listClearanceHoldRecords(borrowings),
  ]);

  return (
    <ReturnInspection
      initialBorrowings={borrowings}
      initialMetrics={metrics}
      initialHolds={holds}
      initialTab={initialTab}
      initialOpenBorrowingId={initialOpenBorrowingId}
    />
  );
}
