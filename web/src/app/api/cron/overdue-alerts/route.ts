import { NextResponse } from "next/server";
import { and, eq, gt, isNotNull, lte, sql } from "drizzle-orm";
import { borrowingTransactions, db, notifications } from "@/db";
import { syncOverdueBorrowings } from "@/lib/borrowings";
import { verifyCronAuthorization } from "@/lib/cron-auth";
import { notifyUsers } from "@/lib/notifications";
import { expireUnclaimedApprovedReservations } from "@/lib/reservation-expiration";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = verifyCronAuthorization(request);
  if (authError) {
    return authError;
  }

  try {
    await syncOverdueBorrowings();
    const expiredReservationsCount = await expireUnclaimedApprovedReservations();
    const [overdueRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(borrowingTransactions)
      .where(eq(borrowingTransactions.status, "Overdue"));

    const now = new Date();
    const twoHoursLater = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const dueSoonRows = await db
      .select({
        id: borrowingTransactions.id,
        borrower_id: borrowingTransactions.borrower_id,
        due_at: borrowingTransactions.due_at,
      })
      .from(borrowingTransactions)
      .where(
        and(
          eq(borrowingTransactions.status, "Borrowed"),
          isNotNull(borrowingTransactions.borrower_id),
          gt(borrowingTransactions.due_at, now),
          lte(borrowingTransactions.due_at, twoHoursLater)
        )
      );

    let dueSoonAlertsSent = 0;
    if (dueSoonRows.length > 0) {
      const existingToday = await db
        .select({
          user_id: notifications.user_id,
          message: notifications.message,
        })
        .from(notifications)
        .where(
          and(
            eq(notifications.notification_type, "DUE_SOON_WARNING"),
            gt(notifications.created_at, startOfToday)
          )
        );

      const toNotify = dueSoonRows.filter((row) => {
        if (!row.borrower_id) return false;
        const tag = `borrowing #${row.id}`;
        return !existingToday.some(
          (n) => n.user_id === row.borrower_id && n.message.includes(tag)
        );
      });

      if (toNotify.length > 0) {
        await notifyUsers(
          toNotify.map((row) => ({
            user_id: row.borrower_id as number,
            notification_type: "DUE_SOON_WARNING",
            channel: "Both",
            emailSubject: `SupplyTrack Return Due Soon (#${row.id})`,
            message: `Reminder: Your borrowed equipment (borrowing #${row.id}) is due soon at ${row.due_at.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}. Please return it to the CSR counter on time.`,
          }))
        );
        dueSoonAlertsSent = toNotify.length;
      }
    }

    return NextResponse.json({
      ok: true,
      active_overdue_count: Number(overdueRow?.count ?? 0),
      due_soon_alerts_sent: dueSoonAlertsSent,
      expired_reservations_count: expiredReservationsCount,
      ran_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/cron/overdue-alerts error:", error);
    return NextResponse.json(
      { error: "Failed to run overdue alerts cron job." },
      { status: 500 }
    );
  }
}
