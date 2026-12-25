import React from "react";
import { eq, lte, sql } from "drizzle-orm";
import { db, academicTerms, inventoryItems } from "@/db";
import { requirePageRole } from "@/lib/auth/server";
import { getOverdueAndHoldCount } from "@/lib/borrowings";
import { isDesktopMode } from "@/lib/desktop-mode";
import { getLayoutSummaryFromSqlite } from "@/lib/desktop-sqlite";
import { getPendingCsrReservationsCount } from "@/lib/reservations";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requirePageRole(["CSR Custodian"]);

  if (isDesktopMode()) {
    const summary = getLayoutSummaryFromSqlite();
    return (
      <AdminShell
        user={user}
        activeTerm={summary.activeTerm}
        lowStockCount={summary.lowStockCount}
        pendingReservationsCount={summary.pendingReservationsCount}
        pendingReturnsCount={summary.pendingReturnsCount}
      >
        {children}
      </AdminShell>
    );
  }

  const [activeTermRow] = await db
    .select({
      school_year: academicTerms.school_year,
      trimester: academicTerms.trimester,
      reservation_intake_open: academicTerms.reservation_intake_open,
    })
    .from(academicTerms)
    .where(eq(academicTerms.is_active, true))
    .limit(1);

  const [lowStockRow] = await db
    .select({
      count: sql<number>`COUNT(*)`,
    })
    .from(inventoryItems)
    .where(
      lte(inventoryItems.available_quantity, inventoryItems.min_stock_threshold)
    );

  const [pendingReservationsCount, pendingReturnsCount] = await Promise.all([
    getPendingCsrReservationsCount(user.id),
    getOverdueAndHoldCount(),
  ]);

  return (
    <AdminShell
      user={user}
      activeTerm={activeTermRow ?? null}
      lowStockCount={Number(lowStockRow?.count ?? 0)}
      pendingReservationsCount={pendingReservationsCount}
      pendingReturnsCount={pendingReturnsCount}
    >
      {children}
    </AdminShell>
  );
}
