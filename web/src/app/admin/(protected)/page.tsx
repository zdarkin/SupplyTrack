import { eq, lte, sql } from "drizzle-orm";
import { academicTerms, db, inventoryItems, reservations } from "@/db";
import {
  getCounterLogbookMetrics,
  listClearanceHoldRecords,
  listHydratedBorrowings,
} from "@/lib/borrowings";
import { CounterLogbook } from "@/components/admin/counter-logbook";

export const dynamic = "force-dynamic";

export default async function AdminCounterOverviewPage() {
  const borrowings = await listHydratedBorrowings();
  const [
    metrics,
    clearanceHolds,
    [lowStockRow],
    [pendingResRow],
    [activeTermRow],
  ] = await Promise.all([
    getCounterLogbookMetrics(borrowings),
    listClearanceHoldRecords(borrowings),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(inventoryItems)
      .where(
        lte(
          inventoryItems.available_quantity,
          inventoryItems.min_stock_threshold
        )
      ),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(reservations)
      .where(eq(reservations.status, "Pending CSR Review")),
    db
      .select({
        school_year: academicTerms.school_year,
        trimester: academicTerms.trimester,
      })
      .from(academicTerms)
      .where(eq(academicTerms.is_active, true))
      .limit(1),
  ]);

  const activeTermLabel = activeTermRow
    ? `AY ${activeTermRow.school_year} · Trimester ${activeTermRow.trimester}`
    : null;

  return (
    <CounterLogbook
      initialBorrowings={borrowings}
      initialMetrics={metrics}
      initialClearanceHolds={clearanceHolds}
      lowStockCount={Number(lowStockRow?.count ?? 0)}
      pendingReservationsCount={Number(pendingResRow?.count ?? 0)}
      activeTermLabel={activeTermLabel}
    />
  );
}
