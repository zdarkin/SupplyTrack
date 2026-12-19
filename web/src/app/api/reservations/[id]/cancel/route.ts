import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, reservations } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { formatShortDate } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { formatReservationCode } from "@/lib/reservations";

interface RouteContext {
  params: { id: string };
}

const custodianCancelSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Enter a cancellation reason (at least 5 characters).")
    .max(1000),
});

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireRole([
    "Nursing Student",
    "Clinical Instructor",
    "CSR Custodian",
  ]);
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
    const [existing] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Reservation not found." },
        { status: 404 }
      );
    }

    // CSR Custodian cancellation of an Approved reservation (strict borrower notification)
    if (auth.user.role === "CSR Custodian") {
      if (existing.status !== "Approved") {
        return NextResponse.json(
          {
            error: `Custodians can cancel Approved reservations from here. This request is currently ${existing.status}.`,
          },
          { status: 409 }
        );
      }

      const body = await request.json().catch(() => null);
      const parsed = custodianCancelSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ??
              "Provide a reason before cancelling an approved reservation.",
          },
          { status: 400 }
        );
      }

      const reason = parsed.data.reason.trim();
      await db
        .update(reservations)
        .set({
          status: "Cancelled",
          csr_remarks: reason,
          csr_reviewed_at: new Date(),
          approved_by_id: auth.user.id,
        })
        .where(eq(reservations.id, reservationId));

      const code = formatReservationCode(reservationId);
      await createNotification({
        user_id: existing.requester_id,
        reservation_id: reservationId,
        notification_type: "CSR_CANCELLED_APPROVED",
        channel: "Both",
        emailSubject: `SupplyTrack Approved Reservation Cancelled (${code})`,
        message: `Your approved reservation ${code} (scheduled for ${formatShortDate(existing.reserved_date)}, ${existing.time_slot}) was cancelled by the CSR Custodian (${auth.user.full_name}). Reason: ${reason}`,
      });

      return NextResponse.json({ ok: true, status: "Cancelled" });
    }

    // Student / CI self-cancellation of their own Pending requests
    if (existing.requester_id !== auth.user.id) {
      return NextResponse.json(
        { error: "You can only cancel your own reservation requests." },
        { status: 403 }
      );
    }

    if (
      existing.status !== "Pending CI Review" &&
      existing.status !== "Pending CSR Review"
    ) {
      return NextResponse.json(
        {
          error: `Reservation is already ${existing.status} and cannot be cancelled.`,
        },
        { status: 409 }
      );
    }

    await db
      .update(reservations)
      .set({ status: "Cancelled" })
      .where(eq(reservations.id, reservationId));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/reservations/[id]/cancel error:", error);
    return NextResponse.json(
      { error: "Unable to cancel reservation." },
      { status: 500 }
    );
  }
}
