import {
  getCounterLogbookMetrics,
  listClearanceHoldRecords,
  listHydratedBorrowings,
} from "@/lib/borrowings";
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
  const borrowings = await listHydratedBorrowings();
  const [metrics, holds] = await Promise.all([
    getCounterLogbookMetrics(borrowings),
    listClearanceHoldRecords(borrowings),
  ]);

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
    parsedId && Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;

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
