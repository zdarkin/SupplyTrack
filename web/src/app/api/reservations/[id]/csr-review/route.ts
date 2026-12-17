import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, reservations } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { formatShortDate } from "@/lib/format";
import {
  notifyUsers,
  type CreateNotificationParams,
} from "@/lib/notifications";
import {
  formatReservationCode,
  listHydratedReservations,
} from "@/lib/reservations";
import {
  getFirstValidationMessage,
  reviewReservationSchema,
} from "@/lib/validations";

interface RouteContext {
  params: { id: string };
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const reservationId = Number(context.params.id);
  if (!Number.isInteger(reservationId) || reservationId <= 0) {
    return NextResponse.json(
      { error: "Invalid reservation ID." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = reviewReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the CSR decision and remarks."
          ),
        },
        { status: 400 }
      );
    }

    const [existing] = await listHydratedReservations({
      role: "CSR Custodian",
      userId: auth.user.id,
      reservationId,
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Reservation request not found." },
        { status: 404 }
      );
    }

    const canReviewOrOverride =
      existing.status === "Pending CSR Review" ||
      existing.status === "Pending CI Review" ||
      existing.status === "CI Declined";

    if (!canReviewOrOverride) {
      return NextResponse.json(
        {
          error: `Reservation is currently ${existing.status}. Only Pending CSR Review, Pending CI Review, or CI Declined requests can receive a CSR Custodian decision.`,
        },
        { status: 409 }
      );
    }

    const isCiOverride =
      existing.status === "Pending CI Review" ||
      existing.status === "CI Declined";

    const { decision, remarks } = parsed.data;
    const cleanRemarks = remarks?.trim() ? remarks.trim() : null;
    const storedCsrRemarks = isCiOverride
      ? cleanRemarks
        ? `[CSR Override] ${cleanRemarks}`
        : decision === "approve"
          ? "Approved via CSR Custodian override of Clinical Instructor verification."
          : "Declined via CSR Custodian override of Clinical Instructor verification."
      : cleanRemarks;

    if (decision === "approve") {
      const unavailableItems = existing.items.filter((item) => !item.sufficient);

      if (unavailableItems.length > 0) {
        const names = unavailableItems
          .map((i) =>
            i.condition_status !== "Available"
              ? `${i.item_name} (${i.condition_status})`
              : `${i.item_name} (requested ${i.quantity}, projected available ${i.projected_available})`
          )
          .join("; ");
        return NextResponse.json(
          {
            error: `Cannot approve due to insufficient projected stock: ${names}.`,
          },
          { status: 409 }
        );
      }

      await db
        .update(reservations)
        .set({
          status: "Approved",
          approved_by_id: auth.user.id,
          csr_remarks: storedCsrRemarks,
          csr_reviewed_at: new Date(),
        })
        .where(eq(reservations.id, reservationId));

      const code = formatReservationCode(reservationId);
      const remarksNote = storedCsrRemarks
        ? ` Remarks: "${storedCsrRemarks}"`
        : "";
      const overrideText = isCiOverride
        ? " (overriding Clinical Instructor verification)"
        : "";

      const outgoing: CreateNotificationParams[] = [
        {
          user_id: existing.requester.id,
          reservation_id: reservationId,
          notification_type: "RESERVATION_CSR_APPROVED",
          channel: "Both",
          emailSubject: `SupplyTrack: Reservation ${code} Approved`,
          message: `Your reservation ${code} for ${formatShortDate(existing.reserved_date)} (${existing.time_slot}) has been approved by the CSR Custodian${overrideText}. Present your Personal Identity QR at the counter during pickup.${remarksNote}`,
        },
      ];

      if (existing.instructor) {
        outgoing.push({
          user_id: existing.instructor.id,
          reservation_id: reservationId,
          notification_type: "RESERVATION_CSR_APPROVED",
          channel: "In-App",
          emailSubject: `SupplyTrack: Request ${code} Approved`,
          message: isCiOverride
            ? `CSR Custodian ${auth.user.full_name} approved ${existing.requester.full_name}'s request ${code} (${formatShortDate(existing.reserved_date)}, ${existing.time_slot}) via CSR override.${remarksNote}`
            : `CSR Custodian approved ${existing.requester.full_name}'s request ${code} (${formatShortDate(existing.reserved_date)}, ${existing.time_slot}).${remarksNote}`,
        });
      }

      await notifyUsers(outgoing);
    } else {
      await db
        .update(reservations)
        .set({
          status: "CSR Declined",
          approved_by_id: auth.user.id,
          csr_remarks: storedCsrRemarks,
          csr_reviewed_at: new Date(),
        })
        .where(eq(reservations.id, reservationId));

      const code = formatReservationCode(reservationId);
      const remarksNote = storedCsrRemarks
        ? ` Remarks: "${storedCsrRemarks}"`
        : "";

      const outgoing: CreateNotificationParams[] = [
        {
          user_id: existing.requester.id,
          reservation_id: reservationId,
          notification_type: "RESERVATION_CSR_DECLINED",
          channel: "Both",
          emailSubject: `SupplyTrack: Reservation ${code} Declined by CSR`,
          message: `Your reservation ${code} for ${formatShortDate(existing.reserved_date)} (${existing.time_slot}) was declined by the CSR Custodian.${remarksNote}`,
        },
      ];

      if (isCiOverride && existing.instructor) {
        outgoing.push({
          user_id: existing.instructor.id,
          reservation_id: reservationId,
          notification_type: "RESERVATION_CSR_DECLINED",
          channel: "In-App",
          emailSubject: `SupplyTrack: Request ${code} Declined by CSR Override`,
          message: `CSR Custodian ${auth.user.full_name} declined ${existing.requester.full_name}'s request ${code} (${formatShortDate(existing.reserved_date)}, ${existing.time_slot}) via CSR override.${remarksNote}`,
        });
      }

      await notifyUsers(outgoing);
    }

    const [updated] = await listHydratedReservations({
      role: "CSR Custodian",
      userId: auth.user.id,
      reservationId,
    });

    return NextResponse.json({ reservation: updated });
  } catch (error) {
    console.error("POST /api/reservations/[id]/csr-review error:", error);
    return NextResponse.json(
      { error: "Unable to record CSR Custodian review decision." },
      { status: 500 }
    );
  }
}
