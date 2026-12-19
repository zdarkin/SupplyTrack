import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { borrowingTransactions, db, reservations } from "@/db";
import { formatShortDate } from "@/lib/format";
import { notifyUsers } from "@/lib/notifications";
import {
  isApprovedReservationExpired,
  PICKUP_EXPIRATION_MS,
} from "@/lib/reservation-expiration-utils";

export { isApprovedReservationExpired, PICKUP_EXPIRATION_MS };

/**
 * Finds Approved reservations unclaimed for >= 24 hours since csr_reviewed_at,
 * transitions them to Expired, and notifies the borrower so stock is released.
 */
export async function expireUnclaimedApprovedReservations(): Promise<number> {
  const cutoff = new Date(Date.now() - PICKUP_EXPIRATION_MS);

  const candidates = await db
    .select({
      id: reservations.id,
      requester_id: reservations.requester_id,
      status: reservations.status,
      csr_reviewed_at: reservations.csr_reviewed_at,
      reserved_date: reservations.reserved_date,
      time_slot: reservations.time_slot,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.status, "Approved"),
        isNotNull(reservations.csr_reviewed_at),
        lte(reservations.csr_reviewed_at, cutoff)
      )
    );

  if (candidates.length === 0) {
    return 0;
  }

  const candidateIds = candidates.map((c) => c.id);
  const linkedBorrowings = await db
    .select({ reservation_id: borrowingTransactions.reservation_id })
    .from(borrowingTransactions)
    .where(inArray(borrowingTransactions.reservation_id, candidateIds));

  const fulfilledSet = new Set(
    linkedBorrowings
      .map((b) => b.reservation_id)
      .filter((id): id is number => id !== null)
  );

  const toExpire = candidates.filter(
    (row) => !fulfilledSet.has(row.id) && isApprovedReservationExpired(row)
  );

  if (toExpire.length === 0) {
    return 0;
  }

  const expireIds = toExpire.map((r) => r.id);

  await db
    .update(reservations)
    .set({ status: "Expired" })
    .where(
      and(
        inArray(reservations.id, expireIds),
        eq(reservations.status, "Approved")
      )
    );

  await notifyUsers(
    toExpire.map((row) => {
      const code = `#RES-${String(row.id).padStart(4, "0")}`;
      return {
        user_id: row.requester_id,
        reservation_id: row.id,
        notification_type: "RESERVATION_EXPIRED",
        channel: "Both",
        emailSubject: `SupplyTrack Reservation Expired (${code})`,
        message: `Your approved reservation ${code} (scheduled for ${formatShortDate(row.reserved_date)}, ${row.time_slot}) was unclaimed for over 24 hours and has expired. Reserved stock has been released. Please submit a new reservation if you still need the equipment.`,
      };
    })
  ).catch((err) => {
    console.warn("[SupplyTrack Expiration] Notification error:", err);
  });

  return toExpire.length;
}
