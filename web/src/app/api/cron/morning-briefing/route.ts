import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db, reservationItems, reservations } from "@/db";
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
    const todayRows = await db
      .select({
        id: reservations.id,
        requester_id: reservations.requester_id,
        status: reservations.status,
        time_slot: reservations.time_slot,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.reserved_date, todayIso),
          inArray(reservations.status, [
            "Approved",
            "Pending CSR Review",
            "Pending CI Review",
          ])
        )
      );

    const approvedRows = todayRows.filter((r) => r.status === "Approved");
    const approvedCount = approvedRows.length;
    const pendingCount = todayRows.length - approvedCount;

    let totalUnits = 0;
    if (todayRows.length > 0) {
      const itemRows = await db
        .select({ quantity: reservationItems.quantity })
        .from(reservationItems)
        .where(
          inArray(
            reservationItems.reservation_id,
            todayRows.map((r) => r.id)
          )
        );
      totalUnits = itemRows.reduce((sum, r) => sum + r.quantity, 0);
    }

    const custodians = await getActiveCsrCustodians();
    if (custodians.length > 0) {
      await notifyUsers(
        custodians.map((csr) => ({
          user_id: csr.id,
          notification_type: "CRON_MORNING_BRIEFING",
          channel: "Both",
          emailSubject: `SupplyTrack Morning Briefing (${todayIso})`,
          message: `Morning CSR Briefing for ${todayIso}: ${approvedCount} approved reservation(s) ready for pickup, ${pendingCount} pending review, totaling ${totalUnits} unit(s).`,
        }))
      );
    }

    if (approvedRows.length > 0) {
      await notifyUsers(
        approvedRows.map((row) => ({
          user_id: row.requester_id,
          reservation_id: row.id,
          notification_type: "PICKUP_REMINDER",
          channel: "Both",
          emailSubject: `SupplyTrack Pickup Reminder (${todayIso})`,
          message: `Reminder: Your approved reservation #${row.id} is scheduled for pickup today (${todayIso}, ${row.time_slot}). Present your Personal Identity QR at the CSR counter.`,
        }))
      );
    }

    return NextResponse.json({
      ok: true,
      date: todayIso,
      approved_count: approvedCount,
      pending_count: pendingCount,
      total_units: totalUnits,
      pickup_reminders_sent: approvedRows.length,
      notified_custodians: custodians.length,
    });
  } catch (error) {
    console.error("GET /api/cron/morning-briefing error:", error);
    return NextResponse.json(
      { error: "Failed to run morning briefing cron job." },
      { status: 500 }
    );
  }
}
