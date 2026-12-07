import { NextResponse } from "next/server";
import { eq, gte, or, sql } from "drizzle-orm";
import { borrowingTransactions, db, syncAuditLogs } from "@/db";
import { verifyCronAuthorization } from "@/lib/cron-auth";
import { getActiveCsrCustodians, notifyUsers } from "@/lib/notifications";
import { getLocalTodayIso } from "@/lib/reservations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = verifyCronAuthorization(request);
  if (authError) {
    return authError;
  }

  try {
    const todayIso = getLocalTodayIso();
    const [y, m, d] = todayIso.split("-").map(Number);
    const manilaStartUtc = new Date(Date.UTC(y, (m || 1) - 1, d || 1) - 8 * 60 * 60 * 1000);

    const [
      [releasedToday],
      [returnedToday],
      [activeNow],
      [overdueNow],
      [conflictCount],
    ] = await Promise.all([
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingTransactions)
        .where(gte(borrowingTransactions.borrowed_at, manilaStartUtc)),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingTransactions)
        .where(gte(borrowingTransactions.returned_at, manilaStartUtc)),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingTransactions)
        .where(
          or(
            eq(borrowingTransactions.status, "Borrowed"),
            eq(borrowingTransactions.status, "Overdue")
          )
        ),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(borrowingTransactions)
        .where(eq(borrowingTransactions.status, "Overdue")),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(syncAuditLogs)
        .where(eq(syncAuditLogs.sync_status, "Conflict Flagged")),
    ]);

    const releasedCount = Number(releasedToday?.count ?? 0);
    const returnedCount = Number(returnedToday?.count ?? 0);
    const activeCount = Number(activeNow?.count ?? 0);
    const overdueCount = Number(overdueNow?.count ?? 0);
    const flaggedSyncCount = Number(conflictCount?.count ?? 0);

    const custodians = await getActiveCsrCustodians();
    if (custodians.length > 0) {
      await notifyUsers(
        custodians.map((csr) => ({
          user_id: csr.id,
          notification_type: "CRON_EOD_SUMMARY",
          channel: "Both",
          emailSubject: `SupplyTrack End-of-Day Reconciliation (${todayIso})`,
          message: `EOD Summary (${todayIso}): ${releasedCount} released today, ${returnedCount} returned today, ${activeCount} currently active out (${overdueCount} overdue), and ${flaggedSyncCount} flagged offline sync item(s) awaiting review.`,
        }))
      );
    }

    return NextResponse.json({
      ok: true,
      date: todayIso,
      released_today: releasedCount,
      returned_today: returnedCount,
      active_out: activeCount,
      overdue_out: overdueCount,
      flagged_sync_conflicts: flaggedSyncCount,
      notified_custodians: custodians.length,
    });
  } catch (error) {
    console.error("GET /api/cron/eod-summary error:", error);
    return NextResponse.json(
      { error: "Failed to run end-of-day summary cron job." },
      { status: 500 }
    );
  }
}
