import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, reservations } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { formatShortDate } from "@/lib/format";
import {
  createNotification,
  getActiveCsrCustodians,
  notifyUsers,
} from "@/lib/notifications";
import {
  formatReservationCode,
  listHydratedReservations,
} from "@/lib/reservations";
import { formatDeclineReasonText } from "@/lib/reservations-shared";
import {
  getFirstValidationMessage,
  reviewReservationSchema,
} from "@/lib/validations";

interface RouteContext {
  params: { id: string };
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireRole(["Clinical Instructor"]);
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
            "Please check your review decision and remarks."
          ),
        },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Reservation request not found." },
        { status: 404 }
      );
    }

    if (
      existing.request_type !== "Student" ||
      existing.instructor_id !== auth.user.id
    ) {
      return NextResponse.json(
        {
          error:
            "You can only review student reservations assigned to your faculty account.",
        },
        { status: 403 }
      );
    }

    const isRoutedAppeal =
      existing.status === "Appealed" &&
      existing.declined_by_role === "Clinical Instructor" &&
      (existing.declined_by_id ?? existing.instructor_id) === auth.user.id;

    if (existing.status !== "Pending CI Review" && !isRoutedAppeal) {
      return NextResponse.json(
        {
          error: `Reservation is currently ${existing.status} and cannot be modified by CI review.`,
        },
        { status: 409 }
      );
    }

    const { decision, remarks, decline_reason, decline_context } = parsed.data;
    const cleanRemarks = remarks?.trim() ? remarks.trim() : null;
    const cleanDeclineReason =
      decision === "decline" ? decline_reason?.trim() || null : null;
    const cleanDeclineContext =
      decision === "decline" ? decline_context?.trim() || null : null;
    const combinedDeclineReason =
      decision === "decline"
        ? formatDeclineReasonText(cleanDeclineReason, cleanDeclineContext)
        : null;
    const nextStatus =
      decision === "approve" ? "Pending CSR Review" : "CI Declined";

    await db
      .update(reservations)
      .set(
        decision === "approve"
          ? {
              status: nextStatus,
              ci_remarks: cleanRemarks,
              ci_reviewed_at: new Date(),
            }
          : {
              status: nextStatus,
              decline_reason: cleanDeclineReason,
              decline_context: cleanDeclineContext,
              declined_by_id: auth.user.id,
              declined_by_role: "Clinical Instructor",
              ci_remarks: combinedDeclineReason ?? cleanRemarks,
              ci_reviewed_at: new Date(),
            }
      )
      .where(eq(reservations.id, reservationId));

    const code = formatReservationCode(reservationId);
    const remarksNote = cleanRemarks ? ` Remarks: "${cleanRemarks}"` : "";

    if (decision === "approve") {
      await createNotification({
        user_id: existing.requester_id,
        reservation_id: reservationId,
        notification_type: "RESERVATION_CI_APPROVED",
        channel: "Both",
        emailSubject: `SupplyTrack: ${code} Endorsed by Clinical Instructor`,
        message: `${auth.user.full_name} endorsed your reservation ${code} and forwarded it to the CSR Custodian for final review.${remarksNote}`,
      });

      const custodians = await getActiveCsrCustodians();
      if (custodians.length > 0) {
        await notifyUsers(
          custodians.map((csr) => ({
            user_id: csr.id,
            reservation_id: reservationId,
            notification_type: "RESERVATION_CI_APPROVED",
            channel: "Both" as const,
            emailSubject: `SupplyTrack: ${code} Ready for CSR Final Review`,
            message: `${auth.user.full_name} endorsed student reservation ${code} (${formatShortDate(existing.reserved_date)}, ${existing.time_slot}). Ready for CSR Custodian approval.${remarksNote}`,
          }))
        );
      }
    } else {
      const reasonDisplay = combinedDeclineReason
        ? ` Reason: ${combinedDeclineReason}.`
        : "";
      await createNotification({
        user_id: existing.requester_id,
        reservation_id: reservationId,
        notification_type: "RESERVATION_CI_DECLINED",
        channel: "Both",
        emailSubject: `SupplyTrack: ${code} Declined by Clinical Instructor`,
        message: `${auth.user.full_name} declined your reservation ${code}.${reasonDisplay}`,
      });
    }

    const [hydrated] = await listHydratedReservations({
      role: auth.user.role,
      userId: auth.user.id,
      reservationId,
    });

    return NextResponse.json({ reservation: hydrated });
  } catch (error) {
    console.error("POST /api/reservations/[id]/ci-review error:", error);
    return NextResponse.json(
      { error: "Unable to record Clinical Instructor decision." },
      { status: 500 }
    );
  }
}
